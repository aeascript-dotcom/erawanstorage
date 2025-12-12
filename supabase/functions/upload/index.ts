// ============================================================================
// Upload Edge Function
// ============================================================================
// Handles resumable upload initialization and completion
// Interfaces with Google Drive API for file uploads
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
    // Verify authentication
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
    }

    const user = await verifyToken(authHeader.replace('Bearer ', ''));
    if (!user) {
      return jsonResponse({ success: false, error: 'Invalid token' }, 401);
    }

    // Parse request
    const { action, ...data } = await req.json();

    // Initialize Supabase client
    const supabase = createSupabaseClient();

    // Route to appropriate handler
    switch (action) {
      case 'initialize':
        return await handleInitialize(supabase, user, data);
      case 'complete':
        return await handleComplete(supabase, user, data);
      default:
        return jsonResponse({ success: false, error: 'Invalid action' }, 400);
    }

  } catch (error) {
    console.error('Upload error:', error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});

/**
 * Initialize resumable upload session
 */
async function handleInitialize(supabase: any, user: any, data: any) {
  const { file_name, file_size, folder_id, description } = data;

  // Validate input
  if (!file_name || !file_size || !folder_id) {
    return jsonResponse({ success: false, error: 'Missing required fields' }, 400);
  }

  // Validate file size (5 GB max)
  const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024;
  if (file_size > MAX_FILE_SIZE) {
    return jsonResponse({
      success: false,
      error: `File size exceeds maximum allowed size (${MAX_FILE_SIZE} bytes)`
    }, 400);
  }

  // For staff: verify folder assignment
  if (user.role === 'staff') {
    const { data: userData } = await supabase
      .from('users')
      .select('assigned_folder_id')
      .eq('id', user.user_id)
      .single();

    if (userData?.assigned_folder_id !== folder_id) {
      return jsonResponse({
        success: false,
        error: 'You do not have permission to upload to this folder'
      }, 403);
    }
  }

  // Get folder Drive ID
  const { data: folder } = await supabase
    .from('folders')
    .select('drive_folder_id')
    .eq('id', folder_id)
    .single();

  if (!folder) {
    return jsonResponse({ success: false, error: 'Folder not found' }, 404);
  }

  // Get OAuth token
  const accessToken = await getAccessToken(supabase);
  if (!accessToken) {
    return jsonResponse({
      success: false,
      error: 'Google Drive not connected. Please contact administrator.'
    }, 503);
  }

  // Check for filename conflicts and auto-rename if needed
  const finalFileName = await resolveFilenameConflict(
    accessToken,
    file_name,
    folder.drive_folder_id
  );

  // Initialize resumable upload session with Google Drive
  const sessionUrl = await initializeDriveUpload(
    accessToken,
    finalFileName,
    file_size,
    folder.drive_folder_id
  );

  // Create upload record in database
  const { data: upload, error: uploadError } = await supabase
    .from('uploads')
    .insert({
      file_name: finalFileName,
      file_size,
      drive_folder_id: folder.drive_folder_id,
      uploaded_by: user.user_id,
      upload_status: 'pending',
      description,
      upload_session_url: sessionUrl,
      bytes_uploaded: 0
    })
    .select()
    .single();

  if (uploadError) {
    throw uploadError;
  }

  // Log action
  await supabase.from('upload_logs').insert({
    action: 'upload',
    file_id: upload.id,
    performed_by: user.user_id,
    message: `Initiated upload: ${finalFileName} (${file_size} bytes)`
  });

  return jsonResponse({
    success: true,
    upload_id: upload.id,
    session_url: sessionUrl,
    file_name: finalFileName
  });
}

/**
 * Complete upload and update database
 */
async function handleComplete(supabase: any, user: any, data: any) {
  const { upload_id, drive_file_id } = data;

  if (!upload_id || !drive_file_id) {
    return jsonResponse({ success: false, error: 'Missing required fields' }, 400);
  }

  // Verify ownership for staff
  if (user.role === 'staff') {
    const { data: upload } = await supabase
      .from('uploads')
      .select('uploaded_by')
      .eq('id', upload_id)
      .single();

    if (upload?.uploaded_by !== user.user_id) {
      return jsonResponse({ success: false, error: 'Unauthorized' }, 403);
    }
  }

  // Update upload record
  const { data: updated, error } = await supabase
    .from('uploads')
    .update({
      drive_file_id,
      upload_status: 'completed',
      bytes_uploaded: supabase.from('uploads').select('file_size').eq('id', upload_id),
      completed_at: new Date().toISOString(),
      upload_session_url: null // Clear session URL
    })
    .eq('id', upload_id)
    .select()
    .single();

  if (error) {
    throw error;
  }

  // Log completion
  await supabase.from('upload_logs').insert({
    action: 'upload',
    file_id: upload_id,
    performed_by: user.user_id,
    message: `Completed upload: ${updated.file_name}`
  });

  return jsonResponse({ success: true, upload: updated });
}

/**
 * Initialize Google Drive resumable upload
 */
async function initializeDriveUpload(
  accessToken: string,
  fileName: string,
  fileSize: number,
  folderId: string
): Promise<string> {
  const metadata = {
    name: fileName,
    parents: [folderId]
  };

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': fileSize.toString()
      },
      body: JSON.stringify(metadata)
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to initialize Drive upload: ${error}`);
  }

  const sessionUrl = response.headers.get('Location');
  if (!sessionUrl) {
    throw new Error('No session URL returned from Google Drive');
  }

  return sessionUrl;
}

/**
 * Check for filename conflicts and auto-rename
 */
async function resolveFilenameConflict(
  accessToken: string,
  fileName: string,
  folderId: string
): Promise<string> {
  // Search for existing files with same name in folder
  const query = `name='${fileName.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed=false`;
  
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)`,
    {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    }
  );

  const data = await response.json();

  if (!data.files || data.files.length === 0) {
    return fileName; // No conflict
  }

  // Auto-rename: filename_001.ext, filename_002.ext, etc.
  const lastDot = fileName.lastIndexOf('.');
  const baseName = lastDot !== -1 ? fileName.slice(0, lastDot) : fileName;
  const extension = lastDot !== -1 ? fileName.slice(lastDot) : '';

  let counter = 1;
  let newName = fileName;

  while (true) {
    newName = `${baseName}_${String(counter).padStart(3, '0')}${extension}`;
    
    const checkQuery = `name='${newName.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed=false`;
    const checkResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(checkQuery)}&fields=files(id)`,
      {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      }
    );

    const checkData = await checkResponse.json();
    
    if (!checkData.files || checkData.files.length === 0) {
      return newName; // Found unique name
    }

    counter++;
    
    if (counter > 999) {
      throw new Error('Too many filename conflicts');
    }
  }
}

/**
 * Get active OAuth access token (with auto-refresh)
 */
async function getAccessToken(supabase: any): Promise<string | null> {
  const { data: token } = await supabase
    .from('google_oauth_tokens')
    .select('*')
    .eq('is_active', true)
    .single();

  if (!token) {
    return null;
  }

  // Check if token is expired
  const expiresAt = new Date(token.expires_at);
  const now = new Date();

  if (expiresAt <= now) {
    // Token expired, refresh it
    return await refreshAccessToken(supabase, token.refresh_token);
  }

  return token.access_token;
}

/**
 * Refresh OAuth access token
 */
async function refreshAccessToken(supabase: any, refreshToken: string): Promise<string> {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID')!;
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')!;

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(`Token refresh failed: ${data.error}`);
  }

  // Update token in database
  const expiresAt = new Date(Date.now() + (data.expires_in * 1000));
  
  await supabase
    .from('google_oauth_tokens')
    .update({
      access_token: data.access_token,
      expires_at: expiresAt.toISOString()
    })
    .eq('is_active', true);

  // Log refresh
  await supabase.from('upload_logs').insert({
    action: 'oauth_refreshed',
    message: 'OAuth token refreshed automatically'
  });

  return data.access_token;
}

// Helper functions

function createSupabaseClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return createClient(supabaseUrl, supabaseServiceKey);
}

async function verifyToken(token: string): Promise<any> {
  try {
    const payload = JSON.parse(atob(token));
    
    if (payload.exp < Date.now()) {
      return null; // Token expired
    }
    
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
