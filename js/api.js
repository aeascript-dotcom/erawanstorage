// ============================================================================
// API Module
// ============================================================================
// Handles all API calls to Supabase Edge Functions
// Implements error handling, authentication, and request/response formatting
// ============================================================================

import { config } from './config.js';
import { getSession, handleApiError } from './utils.js';

/**
 * Make authenticated API request to Supabase Edge Function
 * @param {string} functionName - Name of the Edge Function
 * @param {Object} data - Request payload
 * @param {Object} options - Additional fetch options
 * @returns {Promise<Object>} Response data
 */
async function callEdgeFunction(functionName, data = {}, options = {}) {
    const session = getSession();
    const token = session?.token;
    
    try {
        const response = await fetch(`${config.supabase.functionsUrl}/${functionName}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': token ? `Bearer ${token}` : '',
                ...options.headers
            },
            body: JSON.stringify(data),
            ...options
        });
        
        // Handle non-JSON responses
        const contentType = response.headers.get('content-type');
        let responseData;
        
        if (contentType && contentType.includes('application/json')) {
            responseData = await response.json();
        } else {
            const text = await response.text();
            responseData = { message: text };
        }
        
        // Handle error responses
        if (!response.ok) {
            throw new Error(responseData.error || responseData.message || `HTTP ${response.status}`);
        }
        
        return responseData;
    } catch (error) {
        throw new Error(handleApiError(error));
    }
}

// ============================================================================
// Authentication API
// ============================================================================

/**
 * Login user
 * @param {string} employeeName - Employee name
 * @param {string} employeeCode - Employee code (password)
 * @returns {Promise<Object>} User session data
 */
export async function login(employeeName, employeeCode) {
    return await callEdgeFunction('login', {
        employee_name: employeeName,
        employee_code: employeeCode
    });
}

// ============================================================================
// Upload API
// ============================================================================

/**
 * Initialize resumable upload
 * @param {Object} uploadData - Upload metadata
 * @returns {Promise<Object>} Upload session data with session URL
 */
export async function initializeUpload(uploadData) {
    return await callEdgeFunction('upload', {
        action: 'initialize',
        file_name: uploadData.fileName,
        file_size: uploadData.fileSize,
        folder_id: uploadData.folderId,
        description: uploadData.description
    });
}

/**
 * Upload file chunk to Google Drive resumable upload session
 * @param {string} sessionUrl - Resumable upload session URL
 * @param {Blob} chunk - File chunk to upload
 * @param {number} startByte - Starting byte position
 * @param {number} endByte - Ending byte position
 * @param {number} totalSize - Total file size
 * @param {AbortSignal} signal - Abort signal for cancellation
 * @returns {Promise<Object>} Upload progress or completion data
 */
export async function uploadChunk(sessionUrl, chunk, startByte, endByte, totalSize, signal) {
    try {
        const response = await fetch(sessionUrl, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/octet-stream',
                'Content-Range': `bytes ${startByte}-${endByte - 1}/${totalSize}`
            },
            body: chunk,
            signal
        });
        
        // Google Drive returns 308 for incomplete uploads
        if (response.status === 308) {
            const range = response.headers.get('Range');
            const bytesUploaded = range ? parseInt(range.split('-')[1]) + 1 : endByte;
            
            return {
                status: 'uploading',
                bytesUploaded,
                complete: false
            };
        }
        
        // 200 or 201 means upload is complete
        if (response.status === 200 || response.status === 201) {
            const data = await response.json();
            return {
                status: 'completed',
                complete: true,
                driveFileId: data.id
            };
        }
        
        throw new Error(`Upload failed with status ${response.status}`);
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new Error('Upload cancelled');
        }
        throw error;
    }
}

/**
 * Complete upload and update database
 * @param {string} uploadId - Upload ID from database
 * @param {string} driveFileId - Google Drive file ID
 * @returns {Promise<Object>} Updated upload record
 */
export async function completeUpload(uploadId, driveFileId) {
    return await callEdgeFunction('upload', {
        action: 'complete',
        upload_id: uploadId,
        drive_file_id: driveFileId
    });
}

/**
 * Resume upload from last checkpoint
 * @param {string} uploadId - Upload ID from database
 * @returns {Promise<Object>} Resume data with session URL and bytes uploaded
 */
export async function resumeUpload(uploadId) {
    return await callEdgeFunction('resume', {
        upload_id: uploadId
    });
}

/**
 * Get upload status
 * @param {string} sessionUrl - Resumable upload session URL
 * @returns {Promise<Object>} Current upload status
 */
export async function getUploadStatus(sessionUrl) {
    try {
        const response = await fetch(sessionUrl, {
            method: 'PUT',
            headers: {
                'Content-Range': 'bytes */*'
            }
        });
        
        if (response.status === 308) {
            const range = response.headers.get('Range');
            const bytesUploaded = range ? parseInt(range.split('-')[1]) + 1 : 0;
            
            return {
                status: 'uploading',
                bytesUploaded
            };
        }
        
        if (response.status === 200 || response.status === 201) {
            const data = await response.json();
            return {
                status: 'completed',
                driveFileId: data.id
            };
        }
        
        return {
            status: 'failed',
            error: `Status check failed with ${response.status}`
        };
    } catch (error) {
        throw new Error('Failed to check upload status: ' + error.message);
    }
}

// ============================================================================
// File Management API
// ============================================================================

/**
 * Get uploads (filtered by user role)
 * @param {Object} filters - Filter options
 * @returns {Promise<Array>} List of uploads
 */
export async function getUploads(filters = {}) {
    return await callEdgeFunction('get-uploads', filters);
}

/**
 * Rename file
 * @param {string} uploadId - Upload ID
 * @param {string} newFileName - New file name
 * @returns {Promise<Object>} Updated upload record
 */
export async function renameFile(uploadId, newFileName) {
    return await callEdgeFunction('rename', {
        upload_id: uploadId,
        new_file_name: newFileName
    });
}

/**
 * Delete file
 * @param {string} uploadId - Upload ID
 * @returns {Promise<Object>} Deletion confirmation
 */
export async function deleteFile(uploadId) {
    return await callEdgeFunction('delete', {
        upload_id: uploadId
    });
}

/**
 * Move file to different folder
 * @param {string} uploadId - Upload ID
 * @param {string} newFolderId - New folder ID
 * @returns {Promise<Object>} Updated upload record
 */
export async function moveFile(uploadId, newFolderId) {
    return await callEdgeFunction('move', {
        upload_id: uploadId,
        new_folder_id: newFolderId
    });
}

// ============================================================================
// Folder Management API
// ============================================================================

/**
 * Get folders accessible to current user
 * @returns {Promise<Array>} List of folders
 */
export async function getFolders() {
    return await callEdgeFunction('get-folders', {});
}

/**
 * Sync folders from Google Drive (supervisor/admin only)
 * @returns {Promise<Object>} Sync result
 */
export async function syncFolders() {
    return await callEdgeFunction('sync-folders', {});
}

/**
 * Assign folder to staff member (supervisor only)
 * @param {string} userId - User ID
 * @param {string} folderId - Folder ID
 * @returns {Promise<Object>} Updated user record
 */
export async function assignFolder(userId, folderId) {
    return await callEdgeFunction('assign-folder', {
        user_id: userId,
        folder_id: folderId
    });
}

// ============================================================================
// User Management API
// ============================================================================

/**
 * Get all users (admin/supervisor only)
 * @returns {Promise<Array>} List of users
 */
export async function getUsers() {
    return await callEdgeFunction('get-users', {});
}

/**
 * Create new user
 * @param {Object} userData - User data
 * @returns {Promise<Object>} Created user record
 */
export async function createUser(userData) {
    return await callEdgeFunction('create-user', {
        employee_name: userData.employeeName,
        employee_code: userData.employeeCode,
        role: userData.role,
        assigned_folder_id: userData.assignedFolderId
    });
}

/**
 * Update user password (supervisor only)
 * @param {string} userId - User ID
 * @param {string} newPassword - New password
 * @returns {Promise<Object>} Updated user record
 */
export async function updateUserPassword(userId, newPassword) {
    return await callEdgeFunction('update-password', {
        user_id: userId,
        new_password: newPassword
    });
}

/**
 * Deactivate user
 * @param {string} userId - User ID
 * @returns {Promise<Object>} Updated user record
 */
export async function deactivateUser(userId) {
    return await callEdgeFunction('deactivate-user', {
        user_id: userId
    });
}

// ============================================================================
// Google OAuth API
// ============================================================================

/**
 * Get Google OAuth authorization URL (admin only)
 * @returns {Promise<Object>} OAuth URL and state
 */
export async function getOAuthUrl() {
    return await callEdgeFunction('google-oauth', {
        action: 'get_auth_url'
    });
}

/**
 * Exchange OAuth code for tokens (admin only)
 * @param {string} code - OAuth authorization code
 * @param {string} state - OAuth state for CSRF protection
 * @returns {Promise<Object>} Token exchange result
 */
export async function exchangeOAuthCode(code, state) {
    return await callEdgeFunction('google-oauth', {
        action: 'exchange_code',
        code,
        state
    });
}

/**
 * Get OAuth connection status (admin only)
 * @returns {Promise<Object>} Connection status
 */
export async function getOAuthStatus() {
    return await callEdgeFunction('google-oauth', {
        action: 'get_status'
    });
}

/**
 * Refresh OAuth token (admin only)
 * @returns {Promise<Object>} Refresh result
 */
export async function refreshOAuthToken() {
    return await callEdgeFunction('google-oauth', {
        action: 'refresh_token'
    });
}

/**
 * Get Google Drive quota (admin only)
 * @returns {Promise<Object>} Drive quota information
 */
export async function getDriveQuota() {
    return await callEdgeFunction('get-quota', {});
}

// ============================================================================
// Audit Logs API
// ============================================================================

/**
 * Get audit logs (admin only)
 * @param {Object} filters - Filter options
 * @returns {Promise<Array>} List of log entries
 */
export async function getLogs(filters = {}) {
    return await callEdgeFunction('get-logs', filters);
}
