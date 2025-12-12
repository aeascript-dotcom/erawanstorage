// ============================================================================
// Resume Edge Function
// ============================================================================
// Handles resuming interrupted uploads
// Returns upload session URL and bytes already uploaded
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

    // Verify ownership for staff
    if (user.role === 'staff' && upload.uploaded_by !== user.user_id) {
      return jsonResponse({ success: false, error: 'Unauthorized' }, 403);
    }

    // Check if upload is resumable
    if (upload.upload_status === 'completed') {
      return jsonResponse({
        success: false,
        error: 'Upload already completed'
      }, 400);
    }

    if (!upload.upload_session_url) {
      return jsonResponse({
        success: false,
        error: 'No resumable session found. Please start a new upload.'
      }, 400);
    }

    // Check upload status with Google Drive
    const bytesUploaded = await checkUploadStatus(upload.upload_session_url);

    // Update database
    await supabase
      .from('uploads')
      .update({
        bytes_uploaded: bytesUploaded,
        upload_status: 'uploading'
      })
      .eq('id', upload_id);

    // Log resume action
    await supabase.from('upload_logs').insert({
      action: 'resume',
      file_id: upload_id,
      performed_by: user.user_id,
      message: `Resumed upload: ${upload.file_name} (${bytesUploaded} bytes uploaded)`
    });

    return jsonResponse({
      success: true,
      session_url: upload.upload_session_url,
      bytes_uploaded: bytesUploaded,
      file_size: upload.file_size
    });

  } catch (error) {
    console.error('Resume error:', error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});

/**
 * Check upload status with Google Drive
 */
async function checkUploadStatus(sessionUrl: string): Promise<number> {
  const response = await fetch(sessionUrl, {
    method: 'PUT',
    headers: {
      'Content-Range': 'bytes */*'
    }
  });

  if (response.status === 308) {
    // Incomplete upload
    const range = response.headers.get('Range');
    if (range) {
      const match = range.match(/bytes=0-(\d+)/);
      return match ? parseInt(match[1]) + 1 : 0;
    }
  }

  if (response.status === 200 || response.status === 201) {
    // Upload already complete
    const data = await response.json();
    return data.size || 0;
  }

  return 0;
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
