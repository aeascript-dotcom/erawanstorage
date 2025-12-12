// ============================================================================
// Google OAuth Edge Function
// ============================================================================
// Handles Google OAuth flow for Drive API access
// Admin only
// ============================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GOOGLE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly'
];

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

    // Only admin can manage OAuth
    if (user.role !== 'admin') {
      return jsonResponse({ success: false, error: 'Forbidden' }, 403);
    }

    const { action, ...data } = await req.json();

    const supabase = createSupabaseClient();

    switch (action) {
      case 'get_auth_url':
        return await getAuthUrl();
      case 'exchange_code':
        return await exchangeCode(supabase, user, data);
      case 'get_status':
        return await getOAuthStatus(supabase);
      case 'refresh_token':
        return await refreshToken(supabase);
      default:
        return jsonResponse({ success: false, error: 'Invalid action' }, 400);
    }

  } catch (error) {
    console.error('OAuth error:', error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});

/**
 * Get Google OAuth authorization URL
 */
async function getAuthUrl() {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID')!;
  const redirectUri = Deno.env.get('GOOGLE_REDIRECT_URI')!;

  // Generate CSRF state token
  const state = crypto.randomUUID();

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.append('client_id', clientId);
  authUrl.searchParams.append('redirect_uri', redirectUri);
  authUrl.searchParams.append('response_type', 'code');
  authUrl.searchParams.append('scope', GOOGLE_OAUTH_SCOPES.join(' '));
  authUrl.searchParams.append('access_type', 'offline');
  authUrl.searchParams.append('prompt', 'consent');
  authUrl.searchParams.append('state', state);

  return jsonResponse({
    success: true,
    auth_url: authUrl.toString(),
    state
  });
}

/**
 * Exchange authorization code for tokens
 */
async function exchangeCode(supabase: any, user: any, data: any) {
  const { code, state } = data;

  if (!code) {
    return jsonResponse({ success: false, error: 'Code required' }, 400);
  }

  const clientId = Deno.env.get('GOOGLE_CLIENT_ID')!;
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')!;
  const redirectUri = Deno.env.get('GOOGLE_REDIRECT_URI')!;

  // Exchange code for tokens
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    })
  });

  const tokenData = await response.json();

  if (!response.ok) {
    throw new Error(`Token exchange failed: ${tokenData.error}`);
  }

  const expiresAt = new Date(Date.now() + (tokenData.expires_in * 1000));

  // Deactivate existing tokens
  await supabase
    .from('google_oauth_tokens')
    .update({ is_active: false })
    .eq('is_active', true);

  // Store new tokens
  const { error: insertError } = await supabase
    .from('google_oauth_tokens')
    .insert({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      token_type: tokenData.token_type || 'Bearer',
      expires_at: expiresAt.toISOString(),
      scope: tokenData.scope,
      authorized_by: user.user_id,
      is_active: true
    });

  if (insertError) {
    throw insertError;
  }

  // Log action
  await supabase.from('upload_logs').insert({
    action: 'oauth_connected',
    performed_by: user.user_id,
    message: 'Google Drive connected successfully'
  });

  return jsonResponse({
    success: true,
    message: 'Google Drive connected successfully',
    expires_at: expiresAt.toISOString()
  });
}

/**
 * Get OAuth connection status
 */
async function getOAuthStatus(supabase: any) {
  const { data: token } = await supabase
    .from('google_oauth_tokens')
    .select('expires_at, created_at')
    .eq('is_active', true)
    .single();

  if (!token) {
    return jsonResponse({
      success: true,
      connected: false
    });
  }

  const expiresAt = new Date(token.expires_at);
  const isExpired = expiresAt <= new Date();

  return jsonResponse({
    success: true,
    connected: !isExpired,
    expires_at: token.expires_at,
    connected_at: token.created_at
  });
}

/**
 * Manually refresh OAuth token
 */
async function refreshToken(supabase: any) {
  const { data: token } = await supabase
    .from('google_oauth_tokens')
    .select('refresh_token')
    .eq('is_active', true)
    .single();

  if (!token) {
    return jsonResponse({
      success: false,
      error: 'No active OAuth connection'
    }, 404);
  }

  const clientId = Deno.env.get('GOOGLE_CLIENT_ID')!;
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')!;

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: token.refresh_token,
      grant_type: 'refresh_token'
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(`Token refresh failed: ${data.error}`);
  }

  const expiresAt = new Date(Date.now() + (data.expires_in * 1000));

  await supabase
    .from('google_oauth_tokens')
    .update({
      access_token: data.access_token,
      expires_at: expiresAt.toISOString()
    })
    .eq('is_active', true);

  // Log action
  await supabase.from('upload_logs').insert({
    action: 'oauth_refreshed',
    message: 'OAuth token refreshed manually'
  });

  return jsonResponse({
    success: true,
    message: 'Token refreshed successfully',
    expires_at: expiresAt.toISOString()
  });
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
