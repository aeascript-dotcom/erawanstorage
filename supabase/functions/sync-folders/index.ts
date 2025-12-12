// ============================================================================
// Sync Folders Edge Function
// ============================================================================
// Syncs Google Drive folder structure to database
// Admin and supervisor only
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

    // Only supervisor and admin can sync folders
    if (!['supervisor', 'admin'].includes(user.role)) {
      return jsonResponse({ success: false, error: 'Forbidden' }, 403);
    }

    const supabase = createSupabaseClient();

    // Get OAuth token
    const accessToken = await getAccessToken(supabase);
    if (!accessToken) {
      return jsonResponse({
        success: false,
        error: 'Google Drive not connected'
      }, 503);
    }

    // Fetch all folders from Google Drive
    const folders = await fetchAllFolders(accessToken);

    // Sync folders to database
    let syncedCount = 0;

    for (const folder of folders) {
      // Check if folder exists
      const { data: existing } = await supabase
        .from('folders')
        .select('id')
        .eq('drive_folder_id', folder.id)
        .single();

      if (existing) {
        // Update existing folder
        await supabase
          .from('folders')
          .update({
            display_name: folder.name,
            parent_folder_id: folder.parent_id || null
          })
          .eq('drive_folder_id', folder.id);
      } else {
        // Insert new folder
        await supabase
          .from('folders')
          .insert({
            drive_folder_id: folder.id,
            display_name: folder.name,
            parent_folder_id: folder.parent_id || null
          });
      }

      syncedCount++;
    }

    // Log action
    await supabase.from('upload_logs').insert({
      action: 'folder_sync',
      performed_by: user.user_id,
      message: `Synced ${syncedCount} folders from Google Drive`
    });

    return jsonResponse({
      success: true,
      folders_synced: syncedCount,
      message: `Successfully synced ${syncedCount} folders`
    });

  } catch (error) {
    console.error('Sync folders error:', error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});

/**
 * Fetch all folders from Google Drive
 */
async function fetchAllFolders(accessToken: string): Promise<any[]> {
  const folders: any[] = [];
  let pageToken: string | null = null;

  do {
    const url = new URL('https://www.googleapis.com/drive/v3/files');
    url.searchParams.append('q', "mimeType='application/vnd.google-apps.folder' and trashed=false");
    url.searchParams.append('fields', 'nextPageToken, files(id, name, parents)');
    url.searchParams.append('pageSize', '1000');
    
    if (pageToken) {
      url.searchParams.append('pageToken', pageToken);
    }

    const response = await fetch(url.toString(), {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch folders: ${response.status}`);
    }

    const data = await response.json();

    for (const file of data.files || []) {
      folders.push({
        id: file.id,
        name: file.name,
        parent_id: file.parents?.[0] || null
      });
    }

    pageToken = data.nextPageToken || null;
  } while (pageToken);

  return folders;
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
