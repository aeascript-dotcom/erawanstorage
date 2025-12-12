// ============================================================================
// Dashboard Module (Supervisor/Admin)
// ============================================================================
// Handles dashboard functionality for supervisors and admins
// ============================================================================

import {
    getUploads,
    renameFile,
    deleteFile,
    syncFolders,
    getUsers,
    createUser,
    getOAuthStatus,
    getOAuthUrl,
    getDriveQuota,
    getLogs
} from './api.js';
import {
    requireAuth,
    getSession,
    clearSession,
    formatBytes,
    formatDate,
    showError,
    hideError,
    hasRole,
    sanitizeFilename,
    debounce
} from './utils.js';

// Check authentication and role
if (!requireAuth() || !hasRole(['supervisor', 'admin'])) {
    window.location.href = '/upload.html';
}

// DOM Elements
const userGreeting = document.getElementById('userGreeting');
const userRole = document.getElementById('userRole');
const logoutButton = document.getElementById('logoutButton');

// Admin controls
const adminControls = document.getElementById('adminControls');
const oauthStatus = document.getElementById('oauthStatus');
const connectDriveButton = document.getElementById('connectDriveButton');
const refreshTokenButton = document.getElementById('refreshTokenButton');
const quotaInfo = document.getElementById('quotaInfo');
const addSupervisorButton = document.getElementById('addSupervisorButton');
const viewAllUsersButton = document.getElementById('viewAllUsersButton');
const viewLogsButton = document.getElementById('viewLogsButton');

// Supervisor controls
const supervisorControls = document.getElementById('supervisorControls');
const syncFoldersButton = document.getElementById('syncFoldersButton');
const manageStaffButton = document.getElementById('manageStaffButton');
const assignFoldersButton = document.getElementById('assignFoldersButton');

// Uploads table
const refreshButton = document.getElementById('refreshButton');
const filterUploader = document.getElementById('filterUploader');
const filterStatus = document.getElementById('filterStatus');
const sortBy = document.getElementById('sortBy');
const searchInput = document.getElementById('searchInput');
const uploadsTableContainer = document.getElementById('uploadsTableContainer');
const pagination = document.getElementById('pagination');
const prevPage = document.getElementById('prevPage');
const nextPage = document.getElementById('nextPage');
const pageInfo = document.getElementById('pageInfo');

// Modals
const previewModal = document.getElementById('previewModal');
const closePreviewModal = document.getElementById('closePreviewModal');
const previewTitle = document.getElementById('previewTitle');
const previewContainer = document.getElementById('previewContainer');

const renameModal = document.getElementById('renameModal');
const closeRenameModal = document.getElementById('closeRenameModal');
const renameForm = document.getElementById('renameForm');
const newFileName = document.getElementById('newFileName');
const cancelRename = document.getElementById('cancelRename');
const renameError = document.getElementById('renameError');

const deleteModal = document.getElementById('deleteModal');
const closeDeleteModal = document.getElementById('closeDeleteModal');
const deleteFileName = document.getElementById('deleteFileName');
const cancelDelete = document.getElementById('cancelDelete');
const confirmDelete = document.getElementById('confirmDelete');
const deleteError = document.getElementById('deleteError');

const addSupervisorModal = document.getElementById('addSupervisorModal');
const closeAddSupervisorModal = document.getElementById('closeAddSupervisorModal');
const addSupervisorForm = document.getElementById('addSupervisorForm');
const supervisorName = document.getElementById('supervisorName');
const supervisorCode = document.getElementById('supervisorCode');
const cancelAddSupervisor = document.getElementById('cancelAddSupervisor');
const addSupervisorError = document.getElementById('addSupervisorError');

// State
let currentUploads = [];
let currentPage = 1;
let itemsPerPage = 20;
let currentFilters = {};
let currentRenameUploadId = null;
let currentDeleteUploadId = null;

// ============================================================================
// Initialization
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
    const session = getSession();
    if (session && session.user) {
        userGreeting.textContent = `Hello, ${session.user.employee_name}`;
        userRole.textContent = session.user.role;
        userRole.className = `role-badge role-${session.user.role}`;
        
        // Show role-specific controls
        if (session.user.role === 'admin') {
            adminControls.classList.remove('hidden');
            supervisorControls.classList.remove('hidden');
            await loadAdminData();
        } else if (session.user.role === 'supervisor') {
            supervisorControls.classList.remove('hidden');
        }
    }
    
    await loadUploads();
    await loadUploaders();
});

// ============================================================================
// Event Listeners
// ============================================================================

logoutButton.addEventListener('click', handleLogout);
refreshButton.addEventListener('click', () => loadUploads());

// Filters
filterUploader.addEventListener('change', handleFilterChange);
filterStatus.addEventListener('change', handleFilterChange);
sortBy.addEventListener('change', handleFilterChange);
searchInput.addEventListener('input', debounce(handleFilterChange, 500));

// Pagination
prevPage.addEventListener('click', () => changePage(currentPage - 1));
nextPage.addEventListener('click', () => changePage(currentPage + 1));

// Admin controls
if (connectDriveButton) {
    connectDriveButton.addEventListener('click', handleConnectDrive);
}
if (refreshTokenButton) {
    refreshTokenButton.addEventListener('click', handleRefreshToken);
}
if (addSupervisorButton) {
    addSupervisorButton.addEventListener('click', () => openModal(addSupervisorModal));
}
if (viewAllUsersButton) {
    viewAllUsersButton.addEventListener('click', handleViewAllUsers);
}
if (viewLogsButton) {
    viewLogsButton.addEventListener('click', handleViewLogs);
}

// Supervisor controls
if (syncFoldersButton) {
    syncFoldersButton.addEventListener('click', handleSyncFolders);
}
if (manageStaffButton) {
    manageStaffButton.addEventListener('click', handleManageStaff);
}
if (assignFoldersButton) {
    assignFoldersButton.addEventListener('click', handleAssignFolders);
}

// Modal controls
closePreviewModal?.addEventListener('click', () => closeModal(previewModal));
closeRenameModal?.addEventListener('click', () => closeModal(renameModal));
closeDeleteModal?.addEventListener('click', () => closeModal(deleteModal));
closeAddSupervisorModal?.addEventListener('click', () => closeModal(addSupervisorModal));

cancelRename?.addEventListener('click', () => closeModal(renameModal));
cancelDelete?.addEventListener('click', () => closeModal(deleteModal));
cancelAddSupervisor?.addEventListener('click', () => closeModal(addSupervisorModal));

renameForm?.addEventListener('submit', handleRenameSubmit);
confirmDelete?.addEventListener('click', handleDeleteConfirm);
addSupervisorForm?.addEventListener('submit', handleAddSupervisorSubmit);

// Close modals on background click
[previewModal, renameModal, deleteModal, addSupervisorModal].forEach(modal => {
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal(modal);
        });
    }
});

// ============================================================================
// Logout
// ============================================================================

function handleLogout() {
    clearSession();
    window.location.href = '/index.html';
}

// ============================================================================
// Admin Data Loading
// ============================================================================

async function loadAdminData() {
    await Promise.all([
        loadOAuthStatus(),
        loadQuota()
    ]);
}

async function loadOAuthStatus() {
    try {
        const status = await getOAuthStatus();
        
        if (status.connected) {
            oauthStatus.innerHTML = `
                <div class="success-message">
                    ✓ Google Drive Connected
                    <br><small>Expires: ${formatDate(status.expires_at)}</small>
                </div>
            `;
            connectDriveButton?.classList.add('hidden');
            refreshTokenButton?.classList.remove('hidden');
        } else {
            oauthStatus.innerHTML = `
                <div class="error-message">
                    ✗ Google Drive Not Connected
                    <br><small>Click below to authorize</small>
                </div>
            `;
            connectDriveButton?.classList.remove('hidden');
            refreshTokenButton?.classList.add('hidden');
        }
    } catch (error) {
        console.error('Error loading OAuth status:', error);
        oauthStatus.innerHTML = `<div class="error-message">Error checking connection</div>`;
    }
}

async function loadQuota() {
    try {
        const quota = await getDriveQuota();
        
        const usedGB = (quota.usage / (1024 ** 3)).toFixed(2);
        const limitGB = (quota.limit / (1024 ** 3)).toFixed(2);
        const percentage = ((quota.usage / quota.limit) * 100).toFixed(1);
        
        quotaInfo.innerHTML = `
            <div style="margin-bottom: 8px;">
                <strong>${usedGB} GB</strong> used of <strong>${limitGB} GB</strong>
            </div>
            <div class="progress-bar-container" style="height: 16px;">
                <div class="progress-bar" style="width: ${percentage}%"></div>
            </div>
            <div style="margin-top: 8px; font-size: 0.875rem; color: var(--text-secondary);">
                ${percentage}% full
            </div>
        `;
    } catch (error) {
        console.error('Error loading quota:', error);
        quotaInfo.innerHTML = `<div class="error-message">Error loading quota</div>`;
    }
}

// ============================================================================
// Admin Actions
// ============================================================================

async function handleConnectDrive() {
    try {
        const { auth_url } = await getOAuthUrl();
        window.location.href = auth_url;
    } catch (error) {
        alert('Failed to get OAuth URL: ' + error.message);
    }
}

async function handleRefreshToken() {
    try {
        const { refreshOAuthToken } = await import('./api.js');
        await refreshOAuthToken();
        await loadOAuthStatus();
        alert('Token refreshed successfully');
    } catch (error) {
        alert('Failed to refresh token: ' + error.message);
    }
}

async function handleViewAllUsers() {
    // TODO: Implement user management modal
    alert('User management feature - to be implemented');
}

async function handleViewLogs() {
    // TODO: Implement logs viewer modal
    alert('Audit logs viewer - to be implemented');
}

async function handleAddSupervisorSubmit(event) {
    event.preventDefault();
    
    hideError(addSupervisorError);
    
    try {
        const userData = {
            employeeName: supervisorName.value.trim(),
            employeeCode: supervisorCode.value,
            role: 'supervisor',
            assignedFolderId: null
        };
        
        await createUser(userData);
        
        closeModal(addSupervisorModal);
        addSupervisorForm.reset();
        
        alert('Supervisor created successfully');
        
    } catch (error) {
        showError(addSupervisorError, error.message || 'Failed to create supervisor');
    }
}

// ============================================================================
// Supervisor Actions
// ============================================================================

async function handleSyncFolders() {
    if (!confirm('Sync folders from Google Drive? This may take a moment.')) return;
    
    try {
        const result = await syncFolders();
        alert(`Sync complete: ${result.folders_synced} folders synced`);
    } catch (error) {
        alert('Failed to sync folders: ' + error.message);
    }
}

async function handleManageStaff() {
    // TODO: Implement staff management modal
    alert('Staff management feature - to be implemented');
}

async function handleAssignFolders() {
    // TODO: Implement folder assignment modal
    alert('Folder assignment feature - to be implemented');
}

// ============================================================================
// Load Uploads
// ============================================================================

async function loadUploads() {
    try {
        uploadsTableContainer.innerHTML = '<div class="loading-spinner">Loading uploads...</div>';
        
        const uploads = await getUploads(currentFilters);
        currentUploads = uploads || [];
        
        if (currentUploads.length === 0) {
            uploadsTableContainer.innerHTML = `
                <div class="empty-state">
                    <h3>No uploads found</h3>
                    <p>No footage has been uploaded yet</p>
                </div>
            `;
            pagination.classList.add('hidden');
            return;
        }
        
        renderUploads();
        
    } catch (error) {
        console.error('Error loading uploads:', error);
        uploadsTableContainer.innerHTML = `
            <div class="error-message">
                Failed to load uploads: ${error.message}
            </div>
        `;
    }
}

async function loadUploaders() {
    try {
        const users = await getUsers();
        
        filterUploader.innerHTML = '<option value="">All Users</option>';
        
        users.forEach(user => {
            const option = document.createElement('option');
            option.value = user.id;
            option.textContent = `${user.employee_name} (${user.role})`;
            filterUploader.appendChild(option);
        });
        
    } catch (error) {
        console.error('Error loading users:', error);
    }
}

// ============================================================================
// Render Uploads Table
// ============================================================================

function renderUploads() {
    // Apply search filter
    let filtered = currentUploads;
    
    if (searchInput.value.trim()) {
        const query = searchInput.value.toLowerCase();
        filtered = filtered.filter(u => u.file_name.toLowerCase().includes(query));
    }
    
    // Apply sorting
    filtered = sortUploads(filtered);
    
    // Calculate pagination
    const totalPages = Math.ceil(filtered.length / itemsPerPage);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const pageUploads = filtered.slice(startIndex, endIndex);
    
    // Build table
    const table = document.createElement('table');
    table.innerHTML = `
        <thead>
            <tr>
                <th>File Name</th>
                <th>Size</th>
                <th>Uploaded By</th>
                <th>Description</th>
                <th>Status</th>
                <th>Date</th>
                <th>Actions</th>
            </tr>
        </thead>
        <tbody>
            ${pageUploads.map(upload => `
                <tr>
                    <td>${upload.file_name}</td>
                    <td>${formatBytes(upload.file_size)}</td>
                    <td>${upload.uploader_name || 'Unknown'}</td>
                    <td>${upload.description || '-'}</td>
                    <td><span class="status-badge status-${upload.upload_status}">${upload.upload_status}</span></td>
                    <td>${formatDate(upload.created_at)}</td>
                    <td class="table-actions">
                        ${upload.upload_status === 'completed' ? `
                            <button class="btn btn-secondary btn-small" onclick="window.previewFile('${upload.drive_file_id}', '${upload.file_name}')">Preview</button>
                            <button class="btn btn-secondary btn-small" onclick="window.renameFileAction('${upload.id}', '${upload.file_name}')">Rename</button>
                            <button class="btn btn-danger btn-small" onclick="window.deleteFileAction('${upload.id}', '${upload.file_name}')">Delete</button>
                        ` : ''}
                    </td>
                </tr>
            `).join('')}
        </tbody>
    `;
    
    uploadsTableContainer.innerHTML = '';
    uploadsTableContainer.appendChild(table);
    
    // Update pagination
    if (totalPages > 1) {
        pagination.classList.remove('hidden');
        pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
        prevPage.disabled = currentPage === 1;
        nextPage.disabled = currentPage === totalPages;
    } else {
        pagination.classList.add('hidden');
    }
}

function sortUploads(uploads) {
    const [field, direction] = sortBy.value.split('_');
    
    return uploads.sort((a, b) => {
        let comparison = 0;
        
        switch (field) {
            case 'date':
                comparison = new Date(a.created_at) - new Date(b.created_at);
                break;
            case 'size':
                comparison = a.file_size - b.file_size;
                break;
            case 'name':
                comparison = a.file_name.localeCompare(b.file_name);
                break;
        }
        
        return direction === 'desc' ? -comparison : comparison;
    });
}

function handleFilterChange() {
    currentFilters = {
        uploader_id: filterUploader.value || undefined,
        status: filterStatus.value || undefined
    };
    
    currentPage = 1;
    loadUploads();
}

function changePage(page) {
    currentPage = page;
    renderUploads();
}

// ============================================================================
// File Actions (exposed globally)
// ============================================================================

window.previewFile = (driveFileId, fileName) => {
    previewTitle.textContent = fileName;
    
    // Embed Google Drive preview
    previewContainer.innerHTML = `
        <iframe
            src="https://drive.google.com/file/d/${driveFileId}/preview"
            width="100%"
            height="600px"
            style="border: none; border-radius: 8px;"
            allow="autoplay"
        ></iframe>
    `;
    
    openModal(previewModal);
};

window.renameFileAction = (uploadId, currentName) => {
    currentRenameUploadId = uploadId;
    newFileName.value = currentName;
    hideError(renameError);
    openModal(renameModal);
};

window.deleteFileAction = (uploadId, fileName) => {
    currentDeleteUploadId = uploadId;
    deleteFileName.textContent = fileName;
    hideError(deleteError);
    openModal(deleteModal);
};

async function handleRenameSubmit(event) {
    event.preventDefault();
    
    hideError(renameError);
    
    try {
        const sanitizedName = sanitizeFilename(newFileName.value.trim());
        
        if (!sanitizedName) {
            showError(renameError, 'Please enter a valid file name');
            return;
        }
        
        await renameFile(currentRenameUploadId, sanitizedName);
        
        closeModal(renameModal);
        await loadUploads();
        
    } catch (error) {
        showError(renameError, error.message || 'Failed to rename file');
    }
}

async function handleDeleteConfirm() {
    hideError(deleteError);
    
    try {
        await deleteFile(currentDeleteUploadId);
        
        closeModal(deleteModal);
        await loadUploads();
        
    } catch (error) {
        showError(deleteError, error.message || 'Failed to delete file');
    }
}

// ============================================================================
// Modal Management
// ============================================================================

function openModal(modal) {
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }
}

function closeModal(modal) {
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = '';
    }
}
