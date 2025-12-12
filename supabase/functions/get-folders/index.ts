// ============================================================================
// Get Folders Edge Function
// ============================================================================
// Returns folders accessible to current user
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

    const supabase = createSupabaseClient();

    // Staff can only see assigned folders
    if (user.role === 'staff') {
      const { data: userData } = await supabase
        .from('users')
        .select('assigned_folder_id')
        .eq('id', user.user_id)
        .single();

      if (!userData?.assigned_folder_id) {
        return jsonResponse([]);
      }

      const { data: folder } = await supabase
        .from('folders')
        .select('*')
        .eq('id', userData.assigned_folder_id)
        .single();

      return jsonResponse(folder ? [folder] : []);
    }

    // Supervisors and admins can see all folders
    const { data: folders, error } = await supabase
      .from('folders')
      .select('*')
      .order('display_name');

    if (error) {
      throw error;
    }

    return jsonResponse(folders || []);

  } catch (error) {
    console.error('Get folders error:', error);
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
