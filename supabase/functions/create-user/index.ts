// ============================================================================
// Create User Edge Function
// ============================================================================
// Creates new user (admin only for supervisors, supervisor for staff)
// ============================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as bcrypt from 'https://deno.land/x/bcrypt@v0.4.1/mod.ts';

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

    const { employee_name, employee_code, role, assigned_folder_id } = await req.json();

    // Validate input
    if (!employee_name || !employee_code || !role) {
      return jsonResponse({ success: false, error: 'Missing required fields' }, 400);
    }

    // Permission check
    if (user.role === 'supervisor' && role !== 'staff') {
      return jsonResponse({
        success: false,
        error: 'Supervisors can only create staff users'
      }, 403);
    }

    if (user.role !== 'admin' && role === 'supervisor') {
      return jsonResponse({
        success: false,
        error: 'Only admins can create supervisors'
      }, 403);
    }

    if (user.role === 'staff') {
      return jsonResponse({ success: false, error: 'Forbidden' }, 403);
    }

    const supabase = createSupabaseClient();

    // Check if employee name already exists
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('employee_name', employee_name)
      .single();

    if (existing) {
      return jsonResponse({
        success: false,
        error: 'Employee name already exists'
      }, 400);
    }

    // Hash password with bcrypt
    const hashedPassword = await bcrypt.hash(employee_code);

    // Create user
    const { data: newUser, error } = await supabase
      .from('users')
      .insert({
        employee_name,
        employee_code: hashedPassword,
        role,
        assigned_folder_id,
        is_active: true
      })
      .select('id, employee_name, role, created_at')
      .single();

    if (error) {
      throw error;
    }

    // Log action
    await supabase.from('upload_logs').insert({
      action: 'user_created',
      performed_by: user.user_id,
      message: `Created ${role} user: ${employee_name}`
    });

    return jsonResponse({
      success: true,
      user: newUser
    });

  } catch (error) {
    console.error('Create user error:', error);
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
