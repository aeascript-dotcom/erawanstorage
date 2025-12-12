// ============================================================================
// Get Quota Edge Function
// ============================================================================
// Returns Google Drive storage quota (admin only)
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

    // Only admin can view quota
    if (user.role !== 'admin') {
      return jsonResponse({ success: false, error: 'Forbidden' }, 403);
    }

    const supabase = createSupabaseClient();

    // Get OAuth token
    const { data: token } = await supabase
      .from('google_oauth_tokens')
      .select('access_token')
      .eq('is_active', true)
      .single();

    if (!token) {
      return jsonResponse({
        success: false,
        error: 'Google Drive not connected'
      }, 503);
    }

    // Get quota from Google Drive API
    const response = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=storageQuota',
      {
        headers: { 'Authorization': `Bearer ${token.access_token}` }
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to get quota: ${response.status}`);
    }

    const data = await response.json();
    const quota = data.storageQuota;

    return jsonResponse({
      success: true,
      usage: parseInt(quota.usage || '0'),
      limit: parseInt(quota.limit || '0'),
      usage_in_drive: parseInt(quota.usageInDrive || '0'),
      usage_in_trash: parseInt(quota.usageInDriveTrash || '0')
    });

  } catch (error) {
    console.error('Get quota error:', error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});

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
