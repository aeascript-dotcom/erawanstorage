// ============================================================================
// Authentication Module
// ============================================================================
// Handles user login and session management
// ============================================================================

import { login } from './api.js';
import { saveSession, showError, hideError, setButtonLoading } from './utils.js';

// DOM Elements
const loginForm = document.getElementById('loginForm');
const employeeNameInput = document.getElementById('employeeName');
const employeeCodeInput = document.getElementById('employeeCode');
const loginButton = document.getElementById('loginButton');
const errorMessage = document.getElementById('errorMessage');

// ============================================================================
// Event Listeners
// ============================================================================

loginForm.addEventListener('submit', handleLogin);

// ============================================================================
// Login Handler
// ============================================================================

/**
 * Handle login form submission
 * @param {Event} event - Form submit event
 */
async function handleLogin(event) {
    event.preventDefault();
    
    // Clear previous errors
    hideError(errorMessage);
    
    // Get form values
    const employeeName = employeeNameInput.value.trim();
    const employeeCode = employeeCodeInput.value;
    
    // Validate inputs
    if (!employeeName || !employeeCode) {
        showError(errorMessage, 'Please enter both employee name and code');
        return;
    }
    
    // Show loading state
    setButtonLoading(loginButton, true);
    
    try {
        // Call login API
        const response = await login(employeeName, employeeCode);
        
        // Validate response
        if (!response.success) {
            throw new Error(response.error || 'Login failed');
        }
        
        // Save session to localStorage
        saveSession({
            user: response.user,
            token: response.token
        });
        
        // Redirect based on role
        redirectBasedOnRole(response.user.role);
        
    } catch (error) {
        console.error('Login error:', error);
        showError(errorMessage, error.message || 'Login failed. Please check your credentials.');
        setButtonLoading(loginButton, false);
    }
}

/**
 * Redirect user to appropriate page based on role
 * @param {string} role - User role (staff, supervisor, admin)
 */
function redirectBasedOnRole(role) {
    switch (role) {
        case 'staff':
            window.location.href = '/upload.html';
            break;
        case 'supervisor':
        case 'admin':
            window.location.href = '/dashboard.html';
            break;
        default:
            showError(errorMessage, 'Invalid user role');
            setButtonLoading(loginButton, false);
    }
}

// ============================================================================
// Auto-focus on employee name input
// ============================================================================

if (employeeNameInput) {
    employeeNameInput.focus();
}
