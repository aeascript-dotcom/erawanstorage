// ============================================================================
// Delete Edge Function
// ============================================================================
// Handles file deletion with strict permission enforcement
// Deletes from both Google Drive and database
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

    const { upload_id } = await req.json();

    if (!upload_id) {
      return jsonResponse({ success: false, error: 'Upload ID required' }, 400);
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

    // Permission check
    // Staff can only delete their own recently uploaded files (within 1 hour)
    if (user.role === 'staff') {
      if (upload.uploaded_by !== user.user_id) {
        return jsonResponse({ success: false, error: 'Unauthorized' }, 403);
      }

      const uploadTime = new Date(upload.created_at);
      const now = new Date();
      const hoursSinceUpload = (now.getTime() - uploadTime.getTime()) / (1000 * 60 * 60);

      if (hoursSinceUpload > 1) {
        return jsonResponse({
          success: false,
          error: 'You can only delete files uploaded within the last hour'
        }, 403);
      }
    }

    // Supervisors and admins can delete any file
    if (!['supervisor', 'admin'].includes(user.role) && upload.uploaded_by !== user.user_id) {
      return jsonResponse({ success: false, error: 'Unauthorized' }, 403);
    }

    // Delete from Google Drive if file exists
    if (upload.drive_file_id) {
      const accessToken = await getAccessToken(supabase);
      if (accessToken) {
        await deleteFromDrive(accessToken, upload.drive_file_id);
      }
    }

    // Delete from database
    const { error: deleteError } = await supabase
      .from('uploads')
      .delete()
      .eq('id', upload_id);

    if (deleteError) {
      throw deleteError;
    }

    // Log action
    await supabase.from('upload_logs').insert({
      action: 'delete',
      file_id: null, // File no longer exists
      performed_by: user.user_id,
      message: `Deleted: ${upload.file_name}`
    });

    return jsonResponse({ success: true, message: 'File deleted successfully' });

  } catch (error) {
    console.error('Delete error:', error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});

async function deleteFromDrive(accessToken: string, fileId: string): Promise<void> {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}`,
    {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${accessToken}` }
    }
  );

  if (!response.ok && response.status !== 404) {
    throw new Error(`Failed to delete from Drive: ${response.status}`);
  }
}

async function getAccessToken(supabase: any): Promise<string | null> {
  const { data: token } = await supabase
    .from('google_oauth_tokens')
    .select('access_token')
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
