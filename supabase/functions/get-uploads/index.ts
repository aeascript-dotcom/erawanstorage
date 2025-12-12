// ============================================================================
// Get Uploads Edge Function
// ============================================================================
// Returns uploads filtered by user role and permissions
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

    const filters = await req.json();
    const supabase = createSupabaseClient();

    let query = supabase
      .from('uploads')
      .select(`
        *,
        uploader:users!uploaded_by (
          employee_name
        )
      `)
      .order('created_at', { ascending: false });

    // Apply role-based filtering
    if (user.role === 'staff') {
      // Staff can only see their own uploads
      query = query.eq('uploaded_by', user.user_id);
    }

    // Apply additional filters
    if (filters.uploader_id) {
      query = query.eq('uploaded_by', filters.uploader_id);
    }

    if (filters.status) {
      query = query.eq('upload_status', filters.status);
    }

    if (filters.my_uploads === true) {
      query = query.eq('uploaded_by', user.user_id);
    }

    const { data: uploads, error } = await query;

    if (error) {
      throw error;
    }

    // Format response
    const formatted = uploads.map(upload => ({
      ...upload,
      uploader_name: upload.uploader?.employee_name || 'Unknown'
    }));

    return jsonResponse(formatted);

  } catch (error) {
    console.error('Get uploads error:', error);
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
