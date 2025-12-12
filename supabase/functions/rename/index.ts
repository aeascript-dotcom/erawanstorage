// ============================================================================
// Rename Edge Function
// ============================================================================
// Handles file renaming with Google Drive API
// Updates both Drive and database
// ============================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
    }

    const user = await verifyToken(authHeader.replace('Bearer ', ''));
    if (!user) {
      return jsonResponse({ success: false, error: 'Invalid token' }, 401);
    }

    const { upload_id, new_file_name } = await req.json();

    if (!upload_id || !new_file_name) {
      return jsonResponse({ success: false, error: 'Missing required fields' }, 400);
    }

    const supabase = createSupabaseClient();

    // Get upload record
    const { data: upload, error } = await supabase
      .from('uploads')
      .select('*')
      .eq('id', upload_id)
      .single();

    if (error || !upload) {
      return jsonResponse({ success: false, error: 'Upload not found' }, 404);
    }

    // Permission check: staff can only rename their own files
    if (user.role === 'staff' && upload.uploaded_by !== user.user_id) {
      return jsonResponse({ success: false, error: 'Unauthorized' }, 403);
    }

    // Only completed uploads can be renamed
    if (upload.upload_status !== 'completed' || !upload.drive_file_id) {
      return jsonResponse({
        success: false,
        error: 'Only completed uploads can be renamed'
      }, 400);
    }

    // Get OAuth token
    const accessToken = await getAccessToken(supabase);
    if (!accessToken) {
      return jsonResponse({
        success: false,
        error: 'Google Drive not connected'
      }, 503);
    }

    // Rename file in Google Drive
    const driveResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files/${upload.drive_file_id}`,
      {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ name: new_file_name })
      }
    );

    if (!driveResponse.ok) {
      const error = await driveResponse.text();
      throw new Error(`Failed to rename in Drive: ${error}`);
    }

    // Update database
    const { data: updated, error: updateError } = await supabase
      .from('uploads')
      .update({ file_name: new_file_name })
      .eq('id', upload_id)
      .select()
      .single();

    if (updateError) {
      throw updateError;
    }

    // Log action
    await supabase.from('upload_logs').insert({
      action: 'rename',
      file_id: upload_id,
      performed_by: user.user_id,
      message: `Renamed: "${upload.file_name}" → "${new_file_name}"`
    });

    return jsonResponse({ success: true, upload: updated });

  } catch (error) {
    console.error('Rename error:', error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});

async function getAccessToken(supabase: any): Promise<string | null> {
  const { data: token } = await supabase
    .from('google_oauth_tokens')
    .select('access_token, expires_at')
    .eq('is_active', true)
    .single();

  return token?.access_token || null;
}

function createSupabaseClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return createClient(supabaseUrl, supabaseServiceKey);
}

async function verifyToken(token: string): Promise<any> {
  try {
    const payload = JSON.parse(atob(token));
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function jsonResponse(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}
