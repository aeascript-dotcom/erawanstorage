// ============================================================================
// Login Edge Function
// ============================================================================
// Handles user authentication with bcrypt password verification
// Returns JWT token and user session data
// ============================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as bcrypt from 'https://deno.land/x/bcrypt@v0.4.1/mod.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Parse request body
    const { employee_name, employee_code } = await req.json();

    // Validate input
    if (!employee_name || !employee_code) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Employee name and code are required'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Initialize Supabase client with service role key (bypasses RLS)
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Find user by employee name
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('*')
      .eq('employee_name', employee_name)
      .eq('is_active', true)
      .single();

    // Log failed login attempt
    const logFailedLogin = async (message: string) => {
      await supabase.from('upload_logs').insert({
        action: 'login_failure',
        performed_by: null,
        message: `Failed login attempt for: ${employee_name} - ${message}`,
        metadata: {
          employee_name,
          ip: req.headers.get('x-forwarded-for') || 'unknown',
          user_agent: req.headers.get('user-agent') || 'unknown'
        }
      });
    };

    if (userError || !user) {
      await logFailedLogin('User not found or inactive');
      
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Invalid employee name or code'
        }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Verify password with bcrypt
    const passwordMatch = await bcrypt.compare(employee_code, user.employee_code);

    if (!passwordMatch) {
      await logFailedLogin('Invalid password');
      
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Invalid employee name or code'
        }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      );
    }

    // Generate JWT token (simple implementation - in production use proper JWT library)
    const token = await generateToken(user.id, user.role);

    // Log successful login
    await supabase.from('upload_logs').insert({
      action: 'login_success',
      performed_by: user.id,
      message: `Successful login by ${user.employee_name}`,
      metadata: {
        ip: req.headers.get('x-forwarded-for') || 'unknown',
        user_agent: req.headers.get('user-agent') || 'unknown'
      }
    });

    // Return user session
    return new Response(
      JSON.stringify({
        success: true,
        user: {
          id: user.id,
          employee_name: user.employee_name,
          role: user.role,
          assigned_folder_id: user.assigned_folder_id
        },
        token
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );

  } catch (error) {
    console.error('Login error:', error);
    
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Internal server error'
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});

/**
 * Generate simple JWT-like token
 * In production, use proper JWT library with secret signing
 */
async function generateToken(userId: string, role: string): Promise<string> {
  const payload = {
    user_id: userId,
    role,
    exp: Date.now() + (24 * 60 * 60 * 1000) // 24 hours
  };
  
  // Simple base64 encoding (NOT SECURE - use proper JWT in production)
  const tokenData = btoa(JSON.stringify(payload));
  
  return tokenData;
}
