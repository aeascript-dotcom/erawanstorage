-- ============================================================================
-- Footage Upload Web App - Database Schema
-- ============================================================================
-- This schema defines the complete database structure for the footage upload
-- system with role-based access control and comprehensive audit logging.
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- USERS TABLE
-- ============================================================================
-- Stores employee information with hashed passwords (bcrypt)
-- Roles: staff, supervisor, admin
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    employee_name TEXT NOT NULL,
    employee_code TEXT NOT NULL, -- bcrypt hashed password, NEVER plaintext
    role TEXT NOT NULL CHECK (role IN ('staff', 'supervisor', 'admin')),
    assigned_folder_id UUID, -- Foreign key to folders table (for staff)
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT unique_employee_name UNIQUE (employee_name),
    CONSTRAINT valid_role CHECK (role IN ('staff', 'supervisor', 'admin'))
);

-- Index for faster login lookups
CREATE INDEX idx_users_employee_name ON users(employee_name);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_is_active ON users(is_active);

-- ============================================================================
-- FOLDERS TABLE
-- ============================================================================
-- Represents Google Drive folder structure
-- Synced manually by admin or supervisor
-- ============================================================================

CREATE TABLE IF NOT EXISTS folders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    drive_folder_id TEXT NOT NULL UNIQUE, -- Google Drive folder ID
    display_name TEXT NOT NULL,
    parent_folder_id UUID REFERENCES folders(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Prevent circular references
    CONSTRAINT no_self_reference CHECK (id != parent_folder_id)
);

-- Index for faster folder lookups
CREATE INDEX idx_folders_drive_folder_id ON folders(drive_folder_id);
CREATE INDEX idx_folders_parent_folder_id ON folders(parent_folder_id);

-- Add foreign key constraint for users.assigned_folder_id
ALTER TABLE users 
ADD CONSTRAINT fk_users_assigned_folder 
FOREIGN KEY (assigned_folder_id) REFERENCES folders(id) ON DELETE SET NULL;

-- ============================================================================
-- UPLOADS TABLE
-- ============================================================================
-- Tracks all file uploads with metadata
-- Links files to Google Drive and database users
-- ============================================================================

CREATE TABLE IF NOT EXISTS uploads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    file_name TEXT NOT NULL,
    file_size BIGINT NOT NULL, -- File size in bytes
    drive_file_id TEXT, -- Google Drive file ID (null until upload completes)
    drive_folder_id TEXT, -- Google Drive folder ID where file is stored
    uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    upload_status TEXT NOT NULL CHECK (upload_status IN ('pending', 'uploading', 'completed', 'failed')),
    description TEXT, -- Optional user-provided description
    upload_session_url TEXT, -- Resumable upload session URL (null after completion)
    bytes_uploaded BIGINT DEFAULT 0, -- Track progress for resumable uploads
    error_message TEXT, -- Store error details if upload fails
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE, -- Timestamp when upload completed
    
    -- Constraints
    CONSTRAINT valid_upload_status CHECK (upload_status IN ('pending', 'uploading', 'completed', 'failed')),
    CONSTRAINT positive_file_size CHECK (file_size > 0),
    CONSTRAINT valid_bytes_uploaded CHECK (bytes_uploaded >= 0 AND bytes_uploaded <= file_size)
);

-- Indexes for faster queries
CREATE INDEX idx_uploads_uploaded_by ON uploads(uploaded_by);
CREATE INDEX idx_uploads_upload_status ON uploads(upload_status);
CREATE INDEX idx_uploads_drive_folder_id ON uploads(drive_folder_id);
CREATE INDEX idx_uploads_created_at ON uploads(created_at DESC);
CREATE INDEX idx_uploads_drive_file_id ON uploads(drive_file_id);

-- ============================================================================
-- UPLOAD_LOGS TABLE
-- ============================================================================
-- Comprehensive audit log for all system actions
-- Used for debugging, compliance, and security monitoring
-- ============================================================================

CREATE TABLE IF NOT EXISTS upload_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    action TEXT NOT NULL, -- upload, resume, delete, rename, move, error, login_success, login_failure
    file_id UUID REFERENCES uploads(id) ON DELETE SET NULL, -- Can be null for non-file actions
    performed_by UUID REFERENCES users(id) ON DELETE SET NULL, -- Can be null for system actions
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    message TEXT NOT NULL, -- Detailed description of the action
    metadata JSONB, -- Additional structured data (IP address, user agent, etc.)
    
    -- Constraints
    CONSTRAINT valid_action CHECK (action IN (
        'upload', 'resume', 'delete', 'rename', 'move', 'error',
        'login_success', 'login_failure', 'folder_sync', 'user_created',
        'user_updated', 'oauth_connected', 'oauth_refreshed', 'oauth_failed'
    ))
);

-- Indexes for faster log queries
CREATE INDEX idx_upload_logs_action ON upload_logs(action);
CREATE INDEX idx_upload_logs_file_id ON upload_logs(file_id);
CREATE INDEX idx_upload_logs_performed_by ON upload_logs(performed_by);
CREATE INDEX idx_upload_logs_timestamp ON upload_logs(timestamp DESC);

-- ============================================================================
-- GOOGLE_OAUTH_TOKENS TABLE
-- ============================================================================
-- Stores admin's Google OAuth tokens securely
-- Only one active token set at a time (enforced by unique constraint)
-- ============================================================================

CREATE TABLE IF NOT EXISTS google_oauth_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    token_type TEXT NOT NULL DEFAULT 'Bearer',
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    scope TEXT NOT NULL,
    authorized_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Ensure only one active token set
    CONSTRAINT unique_active_token UNIQUE (is_active) WHERE is_active = true
);

-- Index for token lookups
CREATE INDEX idx_google_oauth_tokens_is_active ON google_oauth_tokens(is_active);
CREATE INDEX idx_google_oauth_tokens_expires_at ON google_oauth_tokens(expires_at);

-- ============================================================================
-- TRIGGERS
-- ============================================================================
-- Automatically update updated_at timestamps
-- ============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_folders_updated_at
    BEFORE UPDATE ON folders
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_uploads_updated_at
    BEFORE UPDATE ON uploads
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_google_oauth_tokens_updated_at
    BEFORE UPDATE ON google_oauth_tokens
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
-- Enforce permissions at the database level
-- Backend service uses service role key (bypasses RLS)
-- Frontend uses anon key (subject to RLS)
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_oauth_tokens ENABLE ROW LEVEL SECURITY;

-- Note: Since we're using Edge Functions with service role key,
-- RLS policies are defined for defense-in-depth but Edge Functions bypass them.
-- All permission checks are performed in Edge Functions code.

-- Users table: No direct client access (Edge Functions only)
CREATE POLICY "No direct access to users" ON users
    FOR ALL USING (false);

-- Folders table: No direct client access (Edge Functions only)
CREATE POLICY "No direct access to folders" ON folders
    FOR ALL USING (false);

-- Uploads table: No direct client access (Edge Functions only)
CREATE POLICY "No direct access to uploads" ON uploads
    FOR ALL USING (false);

-- Upload logs table: No direct client access (Edge Functions only)
CREATE POLICY "No direct access to upload_logs" ON upload_logs
    FOR ALL USING (false);

-- Google OAuth tokens table: No direct client access (Edge Functions only)
CREATE POLICY "No direct access to google_oauth_tokens" ON google_oauth_tokens
    FOR ALL USING (false);

-- ============================================================================
-- HELPER FUNCTIONS
-- ============================================================================

-- Function to log actions (called by Edge Functions)
CREATE OR REPLACE FUNCTION log_action(
    p_action TEXT,
    p_file_id UUID,
    p_performed_by UUID,
    p_message TEXT,
    p_metadata JSONB DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
    log_id UUID;
BEGIN
    INSERT INTO upload_logs (action, file_id, performed_by, message, metadata)
    VALUES (p_action, p_file_id, p_performed_by, p_message, p_metadata)
    RETURNING id INTO log_id;
    
    RETURN log_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get active Google OAuth token
CREATE OR REPLACE FUNCTION get_active_oauth_token()
RETURNS TABLE (
    access_token TEXT,
    refresh_token TEXT,
    expires_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        google_oauth_tokens.access_token,
        google_oauth_tokens.refresh_token,
        google_oauth_tokens.expires_at
    FROM google_oauth_tokens
    WHERE is_active = true
    LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- SEED DATA (OPTIONAL - FOR DEVELOPMENT/TESTING)
-- ============================================================================
-- Uncomment below to create initial admin user
-- Password: "admin123" (bcrypt hash)
-- IMPORTANT: Change this in production!
-- ============================================================================

-- INSERT INTO users (employee_name, employee_code, role, is_active)
-- VALUES ('Admin', '$2a$10$rKZ3Z3Z3Z3Z3Z3Z3Z3Z3ZuXXXXXXXXXXXXXXXXXXXXXXXXXX', 'admin', true);
-- Generate real bcrypt hash at: https://bcrypt-generator.com/

-- ============================================================================
-- END OF SCHEMA
-- ============================================================================
