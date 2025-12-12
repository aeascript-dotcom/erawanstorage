// ============================================================================
// Upload Module (Staff)
// ============================================================================
// Handles file upload with resumable support for staff users
// ============================================================================

import {
    initializeUpload,
    uploadChunk,
    completeUpload,
    resumeUpload,
    getFolders,
    getUploads
} from './api.js';
import {
    requireAuth,
    getSession,
    clearSession,
    formatBytes,
    formatDate,
    showError,
    hideError,
    setButtonLoading,
    validateFileSize,
    sanitizeFilename,
    calculateUploadSpeed,
    hasRole
} from './utils.js';
import { config } from './config.js';

// Check authentication and role
if (!requireAuth() || !hasRole('staff')) {
    window.location.href = '/dashboard.html';
}

// DOM Elements
const userGreeting = document.getElementById('userGreeting');
const logoutButton = document.getElementById('logoutButton');
const folderSelect = document.getElementById('folderSelect');
const fileInput = document.getElementById('fileInput');
const fileBrowseButton = document.getElementById('fileBrowseButton');
const fileNameDisplay = document.getElementById('fileNameDisplay');
const fileInfo = document.getElementById('fileInfo');
const fileInfoName = document.getElementById('fileInfoName');
const fileInfoSize = document.getElementById('fileInfoSize');
const fileInfoType = document.getElementById('fileInfoType');
const descriptionInput = document.getElementById('descriptionInput');
const descriptionCounter = document.getElementById('descriptionCounter');
const uploadForm = document.getElementById('uploadForm');
const uploadButton = document.getElementById('uploadButton');
const uploadErrorMessage = document.getElementById('uploadErrorMessage');
const uploadProgress = document.getElementById('uploadProgress');
const uploadStatus = document.getElementById('uploadStatus');
const uploadedBytes = document.getElementById('uploadedBytes');
const totalBytes = document.getElementById('totalBytes');
const uploadSpeed = document.getElementById('uploadSpeed');
const progressBar = document.getElementById('progressBar');
const progressPercentage = document.getElementById('progressPercentage');
const pauseButton = document.getElementById('pauseButton');
const resumeButton = document.getElementById('resumeButton');
const cancelButton = document.getElementById('cancelButton');
const uploadsTableContainer = document.getElementById('uploadsTableContainer');
const refreshUploadsButton = document.getElementById('refreshUploadsButton');

// Upload state
let currentUpload = null;
let abortController = null;
let uploadStartTime = null;

// ============================================================================
// Initialization
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
    const session = getSession();
    if (session && session.user) {
        userGreeting.textContent = `Hello, ${session.user.employee_name}`;
    }
    
    await loadFolders();
    await loadMyUploads();
});

// ============================================================================
// Event Listeners
// ============================================================================

logoutButton.addEventListener('click', handleLogout);
fileBrowseButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', handleFileSelect);
descriptionInput.addEventListener('input', updateCharacterCounter);
uploadForm.addEventListener('submit', handleUploadSubmit);
pauseButton.addEventListener('click', handlePause);
resumeButton.addEventListener('click', handleResume);
cancelButton.addEventListener('click', handleCancel);
refreshUploadsButton.addEventListener('click', loadMyUploads);

// ============================================================================
// Logout
// ============================================================================

function handleLogout() {
    clearSession();
    window.location.href = '/index.html';
}

// ============================================================================
// Load Folders
// ============================================================================

async function loadFolders() {
    try {
        const folders = await getFolders();
        
        folderSelect.innerHTML = '';
        
        if (!folders || folders.length === 0) {
            const option = document.createElement('option');
            option.value = '';
            option.textContent = 'No folders assigned';
            folderSelect.appendChild(option);
            folderSelect.disabled = true;
            return;
        }
        
        // Add placeholder
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Select a folder...';
        folderSelect.appendChild(placeholder);
        
        // Add folders
        folders.forEach(folder => {
            const option = document.createElement('option');
            option.value = folder.id;
            option.textContent = folder.display_name;
            folderSelect.appendChild(option);
        });
        
        folderSelect.disabled = false;
        
    } catch (error) {
        console.error('Error loading folders:', error);
        folderSelect.innerHTML = '<option value="">Error loading folders</option>';
        folderSelect.disabled = true;
    }
}

// ============================================================================
// File Selection
// ============================================================================

function handleFileSelect(event) {
    const file = event.target.files[0];
    
    if (!file) {
        fileNameDisplay.textContent = 'No file chosen';
        fileInfo.classList.add('hidden');
        return;
    }
    
    // Display file name
    fileNameDisplay.textContent = file.name;
    
    // Validate file size
    const validation = validateFileSize(file.size, config.upload.maxFileSize);
    if (!validation.valid) {
        showError(uploadErrorMessage, validation.error);
        fileInput.value = '';
        fileNameDisplay.textContent = 'No file chosen';
        return;
    }
    
    hideError(uploadErrorMessage);
    
    // Show file info
    fileInfoName.textContent = file.name;
    fileInfoSize.textContent = formatBytes(file.size);
    fileInfoType.textContent = file.type || 'Unknown';
    fileInfo.classList.remove('hidden');
}

// ============================================================================
// Character Counter
// ============================================================================

function updateCharacterCounter() {
    const length = descriptionInput.value.length;
    descriptionCounter.textContent = length;
}

// ============================================================================
// Upload Form Submit
// ============================================================================

async function handleUploadSubmit(event) {
    event.preventDefault();
    
    hideError(uploadErrorMessage);
    
    // Validate form
    const folderId = folderSelect.value;
    const file = fileInput.files[0];
    const description = descriptionInput.value.trim();
    
    if (!folderId) {
        showError(uploadErrorMessage, 'Please select a destination folder');
        return;
    }
    
    if (!file) {
        showError(uploadErrorMessage, 'Please select a file to upload');
        return;
    }
    
    // Validate file size again
    const validation = validateFileSize(file.size, config.upload.maxFileSize);
    if (!validation.valid) {
        showError(uploadErrorMessage, validation.error);
        return;
    }
    
    // Initialize upload
    try {
        setButtonLoading(uploadButton, true);
        
        // Initialize resumable upload
        const uploadData = {
            fileName: sanitizeFilename(file.name),
            fileSize: file.size,
            folderId: folderId,
            description: description
        };
        
        const initResponse = await initializeUpload(uploadData);
        
        if (!initResponse.success) {
            throw new Error(initResponse.error || 'Failed to initialize upload');
        }
        
        // Store upload state
        currentUpload = {
            uploadId: initResponse.upload_id,
            sessionUrl: initResponse.session_url,
            file: file,
            totalSize: file.size,
            uploadedBytes: 0
        };
        
        // Show progress UI
        uploadForm.classList.add('hidden');
        uploadProgress.classList.remove('hidden');
        totalBytes.textContent = formatBytes(file.size);
        
        // Start upload
        uploadStartTime = Date.now();
        await startUpload();
        
    } catch (error) {
        console.error('Upload initialization error:', error);
        showError(uploadErrorMessage, error.message || 'Failed to start upload');
        setButtonLoading(uploadButton, false);
    }
}

// ============================================================================
// Upload Process
// ============================================================================

async function startUpload() {
    try {
        abortController = new AbortController();
        
        updateUploadStatus('Uploading', 'status-uploading');
        pauseButton.classList.remove('hidden');
        resumeButton.classList.add('hidden');
        
        const { file, sessionUrl, totalSize } = currentUpload;
        let uploadedBytes = currentUpload.uploadedBytes;
        
        // Upload in chunks
        while (uploadedBytes < totalSize) {
            const start = uploadedBytes;
            const end = Math.min(uploadedBytes + config.upload.chunkSize, totalSize);
            const chunk = file.slice(start, end);
            
            // Upload chunk
            const result = await uploadChunk(
                sessionUrl,
                chunk,
                start,
                end,
                totalSize,
                abortController.signal
            );
            
            uploadedBytes = result.bytesUploaded || end;
            currentUpload.uploadedBytes = uploadedBytes;
            
            // Update UI
            updateProgress(uploadedBytes, totalSize);
            
            // Check if upload is complete
            if (result.complete) {
                await handleUploadComplete(result.driveFileId);
                return;
            }
        }
        
    } catch (error) {
        if (error.message === 'Upload cancelled') {
            updateUploadStatus('Cancelled', 'status-failed');
        } else {
            console.error('Upload error:', error);
            updateUploadStatus('Failed', 'status-failed');
            showError(uploadErrorMessage, error.message || 'Upload failed');
        }
        
        pauseButton.classList.add('hidden');
        resumeButton.classList.remove('hidden');
    }
}

// ============================================================================
// Upload Progress
// ============================================================================

function updateProgress(uploadedBytes, totalSize) {
    const percentage = Math.round((uploadedBytes / totalSize) * 100);
    
    // Update progress bar
    progressBar.style.width = `${percentage}%`;
    progressPercentage.textContent = `${percentage}%`;
    
    // Update bytes display
    uploadedBytes.textContent = formatBytes(uploadedBytes);
    
    // Calculate and display speed
    const elapsedMs = Date.now() - uploadStartTime;
    const speed = calculateUploadSpeed(uploadedBytes, elapsedMs);
    uploadSpeed.textContent = speed ? `(${speed})` : '';
}

function updateUploadStatus(status, statusClass) {
    uploadStatus.textContent = status;
    uploadStatus.className = `status-badge ${statusClass}`;
}

// ============================================================================
// Upload Complete
// ============================================================================

async function handleUploadComplete(driveFileId) {
    try {
        updateUploadStatus('Completing', 'status-uploading');
        
        // Mark upload as complete in database
        await completeUpload(currentUpload.uploadId, driveFileId);
        
        updateUploadStatus('Completed', 'status-completed');
        
        // Hide progress controls
        pauseButton.classList.add('hidden');
        resumeButton.classList.add('hidden');
        cancelButton.classList.add('hidden');
        
        // Reload uploads list
        await loadMyUploads();
        
        // Reset form after delay
        setTimeout(() => {
            resetUploadForm();
        }, 3000);
        
    } catch (error) {
        console.error('Completion error:', error);
        updateUploadStatus('Failed', 'status-failed');
        showError(uploadErrorMessage, 'Upload completed but failed to update database');
    }
}

// ============================================================================
// Upload Controls
// ============================================================================

function handlePause() {
    if (abortController) {
        abortController.abort();
    }
    
    updateUploadStatus('Paused', 'status-pending');
    pauseButton.classList.add('hidden');
    resumeButton.classList.remove('hidden');
}

async function handleResume() {
    if (!currentUpload) return;
    
    try {
        updateUploadStatus('Resuming', 'status-uploading');
        
        // Get current upload status from server
        const resumeResponse = await resumeUpload(currentUpload.uploadId);
        
        if (resumeResponse.success) {
            currentUpload.sessionUrl = resumeResponse.session_url;
            currentUpload.uploadedBytes = resumeResponse.bytes_uploaded || 0;
            
            // Continue upload
            uploadStartTime = Date.now();
            await startUpload();
        } else {
            throw new Error(resumeResponse.error || 'Failed to resume upload');
        }
        
    } catch (error) {
        console.error('Resume error:', error);
        updateUploadStatus('Failed', 'status-failed');
        showError(uploadErrorMessage, error.message || 'Failed to resume upload');
    }
}

function handleCancel() {
    if (abortController) {
        abortController.abort();
    }
    
    currentUpload = null;
    resetUploadForm();
}

// ============================================================================
// Reset Form
// ============================================================================

function resetUploadForm() {
    uploadForm.classList.remove('hidden');
    uploadProgress.classList.add('hidden');
    
    folderSelect.value = '';
    fileInput.value = '';
    fileNameDisplay.textContent = 'No file chosen';
    descriptionInput.value = '';
    fileInfo.classList.add('hidden');
    hideError(uploadErrorMessage);
    setButtonLoading(uploadButton, false);
    
    currentUpload = null;
    abortController = null;
    uploadStartTime = null;
    
    progressBar.style.width = '0%';
    progressPercentage.textContent = '0%';
    pauseButton.classList.add('hidden');
    resumeButton.classList.add('hidden');
    cancelButton.classList.remove('hidden');
}

// ============================================================================
// Load My Uploads
// ============================================================================

async function loadMyUploads() {
    try {
        uploadsTableContainer.innerHTML = '<div class="loading-spinner">Loading your uploads...</div>';
        
        const uploads = await getUploads({ my_uploads: true });
        
        if (!uploads || uploads.length === 0) {
            uploadsTableContainer.innerHTML = `
                <div class="empty-state">
                    <h3>No uploads yet</h3>
                    <p>Your uploaded files will appear here</p>
                </div>
            `;
            return;
        }
        
        // Build table
        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th>File Name</th>
                    <th>Size</th>
                    <th>Status</th>
                    <th>Uploaded</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${uploads.map(upload => `
                    <tr>
                        <td>${upload.file_name}</td>
                        <td>${formatBytes(upload.file_size)}</td>
                        <td><span class="status-badge status-${upload.upload_status}">${upload.upload_status}</span></td>
                        <td>${formatDate(upload.created_at)}</td>
                        <td class="table-actions">
                            ${upload.upload_status === 'completed' ? `
                                <button class="btn btn-secondary btn-small" onclick="window.renameFile('${upload.id}', '${upload.file_name}')">Rename</button>
                                <button class="btn btn-danger btn-small" onclick="window.deleteFile('${upload.id}', '${upload.file_name}')">Delete</button>
                            ` : ''}
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        `;
        
        uploadsTableContainer.innerHTML = '';
        uploadsTableContainer.appendChild(table);
        
    } catch (error) {
        console.error('Error loading uploads:', error);
        uploadsTableContainer.innerHTML = `
            <div class="error-message">
                Failed to load uploads: ${error.message}
            </div>
        `;
    }
}

// ============================================================================
// File Actions (exposed to global scope for onclick handlers)
// ============================================================================

window.renameFile = async (uploadId, currentName) => {
    const newName = prompt(`Enter new name for "${currentName}":`, currentName);
    
    if (!newName || newName === currentName) return;
    
    try {
        const { renameFile } = await import('./api.js');
        await renameFile(uploadId, sanitizeFilename(newName));
        await loadMyUploads();
    } catch (error) {
        alert('Failed to rename file: ' + error.message);
    }
};

window.deleteFile = async (uploadId, fileName) => {
    if (!confirm(`Are you sure you want to delete "${fileName}"?`)) return;
    
    try {
        const { deleteFile } = await import('./api.js');
        await deleteFile(uploadId);
        await loadMyUploads();
    } catch (error) {
        alert('Failed to delete file: ' + error.message);
    }
};
