// ============================================================================
// Configuration Module
// ============================================================================
// Centralized configuration for the application
// Reads from environment or falls back to defaults
// ============================================================================

// Load Supabase configuration from environment
const SUPABASE_URL = window.ENV?.SUPABASE_URL || 'https://your-project.supabase.co';
const SUPABASE_ANON_KEY = window.ENV?.SUPABASE_ANON_KEY || 'your_anon_key_here';

// Application constants
const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024; // 5 GB in bytes
const CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB chunks for resumable uploads

export const config = {
    supabase: {
        url: SUPABASE_URL,
        anonKey: SUPABASE_ANON_KEY,
        functionsUrl: `${SUPABASE_URL}/functions/v1`
    },
    upload: {
        maxFileSize: MAX_FILE_SIZE,
        chunkSize: CHUNK_SIZE
    }
};
