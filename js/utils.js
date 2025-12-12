// ============================================================================
// Utility Functions Module
// ============================================================================
// Common utility functions used across the application
// ============================================================================

/**
 * Format bytes to human-readable file size
 * @param {number} bytes - File size in bytes
 * @param {number} decimals - Number of decimal places
 * @returns {string} Formatted file size (e.g., "1.5 GB")
 */
export function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Format date to readable string
 * @param {string|Date} date - Date to format
 * @returns {string} Formatted date string
 */
export function formatDate(date) {
    const d = new Date(date);
    const options = {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    };
    return d.toLocaleDateString('en-US', options);
}

/**
 * Debounce function to limit how often a function can be called
 * @param {Function} func - Function to debounce
 * @param {number} wait - Wait time in milliseconds
 * @returns {Function} Debounced function
 */
export function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

/**
 * Show error message in specified element
 * @param {HTMLElement} element - Element to show error in
 * @param {string} message - Error message
 */
export function showError(element, message) {
    if (!element) return;
    element.textContent = message;
    element.classList.remove('hidden');
}

/**
 * Hide error message
 * @param {HTMLElement} element - Element to hide
 */
export function hideError(element) {
    if (!element) return;
    element.textContent = '';
    element.classList.add('hidden');
}

/**
 * Show loading state on button
 * @param {HTMLButtonElement} button - Button element
 * @param {boolean} loading - Loading state
 */
export function setButtonLoading(button, loading) {
    if (!button) return;
    
    const textElement = button.querySelector('[id$="Text"]');
    const spinnerElement = button.querySelector('[id$="Spinner"]');
    
    if (loading) {
        button.disabled = true;
        if (textElement) textElement.classList.add('hidden');
        if (spinnerElement) spinnerElement.classList.remove('hidden');
    } else {
        button.disabled = false;
        if (textElement) textElement.classList.remove('hidden');
        if (spinnerElement) spinnerElement.classList.add('hidden');
    }
}

/**
 * Get user session from localStorage
 * @returns {Object|null} User session or null
 */
export function getSession() {
    try {
        const session = localStorage.getItem('user_session');
        return session ? JSON.parse(session) : null;
    } catch (error) {
        console.error('Error getting session:', error);
        return null;
    }
}

/**
 * Save user session to localStorage
 * @param {Object} session - User session object
 */
export function saveSession(session) {
    try {
        localStorage.setItem('user_session', JSON.stringify(session));
    } catch (error) {
        console.error('Error saving session:', error);
    }
}

/**
 * Clear user session from localStorage
 */
export function clearSession() {
    try {
        localStorage.removeItem('user_session');
    } catch (error) {
        console.error('Error clearing session:', error);
    }
}

/**
 * Check if user is authenticated
 * @returns {boolean} True if authenticated
 */
export function isAuthenticated() {
    const session = getSession();
    return session !== null && session.user && session.token;
}

/**
 * Redirect to login page if not authenticated
 */
export function requireAuth() {
    if (!isAuthenticated()) {
        window.location.href = '/index.html';
        return false;
    }
    return true;
}

/**
 * Check if user has required role
 * @param {string|string[]} roles - Required role(s)
 * @returns {boolean} True if user has required role
 */
export function hasRole(roles) {
    const session = getSession();
    if (!session || !session.user) return false;
    
    const userRole = session.user.role;
    const requiredRoles = Array.isArray(roles) ? roles : [roles];
    
    return requiredRoles.includes(userRole);
}

/**
 * Sanitize filename to prevent directory traversal and invalid characters
 * @param {string} filename - Filename to sanitize
 * @returns {string} Sanitized filename
 */
export function sanitizeFilename(filename) {
    // Remove directory traversal attempts
    let sanitized = filename.replace(/\.\./g, '');
    
    // Remove path separators
    sanitized = sanitized.replace(/[\/\\]/g, '');
    
    // Remove invalid characters for file systems
    sanitized = sanitized.replace(/[<>:"|?*]/g, '');
    
    // Trim whitespace
    sanitized = sanitized.trim();
    
    // If empty after sanitization, use a default name
    if (!sanitized) {
        sanitized = 'file';
    }
    
    return sanitized;
}

/**
 * Get file extension from filename
 * @param {string} filename - Filename
 * @returns {string} File extension (with dot)
 */
export function getFileExtension(filename) {
    const lastDot = filename.lastIndexOf('.');
    return lastDot !== -1 ? filename.slice(lastDot) : '';
}

/**
 * Get filename without extension
 * @param {string} filename - Filename
 * @returns {string} Filename without extension
 */
export function getFilenameWithoutExtension(filename) {
    const lastDot = filename.lastIndexOf('.');
    return lastDot !== -1 ? filename.slice(0, lastDot) : filename;
}

/**
 * Validate file size
 * @param {number} fileSize - File size in bytes
 * @param {number} maxSize - Maximum allowed size in bytes
 * @returns {Object} Validation result with valid and error properties
 */
export function validateFileSize(fileSize, maxSize) {
    if (fileSize > maxSize) {
        return {
            valid: false,
            error: `File size (${formatBytes(fileSize)}) exceeds maximum allowed size (${formatBytes(maxSize)})`
        };
    }
    return { valid: true };
}

/**
 * Create abort controller with timeout
 * @param {number} timeoutMs - Timeout in milliseconds
 * @returns {AbortController} Abort controller
 */
export function createAbortController(timeoutMs = 30000) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    
    // Clear timeout when request completes
    controller.signal.addEventListener('abort', () => clearTimeout(timeoutId));
    
    return controller;
}

/**
 * Calculate upload speed
 * @param {number} bytesUploaded - Bytes uploaded
 * @param {number} elapsedMs - Elapsed time in milliseconds
 * @returns {string} Upload speed (e.g., "5.2 MB/s")
 */
export function calculateUploadSpeed(bytesUploaded, elapsedMs) {
    if (elapsedMs === 0) return '';
    
    const bytesPerSecond = (bytesUploaded / elapsedMs) * 1000;
    return formatBytes(bytesPerSecond) + '/s';
}

/**
 * Estimate remaining time
 * @param {number} bytesRemaining - Bytes remaining
 * @param {number} bytesPerSecond - Upload speed in bytes/second
 * @returns {string} Estimated time remaining
 */
export function estimateTimeRemaining(bytesRemaining, bytesPerSecond) {
    if (bytesPerSecond === 0) return 'Calculating...';
    
    const secondsRemaining = Math.ceil(bytesRemaining / bytesPerSecond);
    
    if (secondsRemaining < 60) {
        return `${secondsRemaining}s`;
    } else if (secondsRemaining < 3600) {
        const minutes = Math.floor(secondsRemaining / 60);
        return `${minutes}m`;
    } else {
        const hours = Math.floor(secondsRemaining / 3600);
        const minutes = Math.floor((secondsRemaining % 3600) / 60);
        return `${hours}h ${minutes}m`;
    }
}

/**
 * Handle API errors and return user-friendly message
 * @param {Error} error - Error object
 * @returns {string} User-friendly error message
 */
export function handleApiError(error) {
    console.error('API Error:', error);
    
    if (error.message === 'Failed to fetch') {
        return 'Network error. Please check your internet connection.';
    }
    
    if (error.message.includes('401') || error.message.includes('Unauthorized')) {
        clearSession();
        window.location.href = '/index.html';
        return 'Session expired. Please login again.';
    }
    
    if (error.message.includes('403') || error.message.includes('Forbidden')) {
        return 'You do not have permission to perform this action.';
    }
    
    if (error.message.includes('404')) {
        return 'Resource not found.';
    }
    
    if (error.message.includes('500')) {
        return 'Server error. Please try again later.';
    }
    
    return error.message || 'An unexpected error occurred.';
}
