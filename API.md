# API Documentation - Footage Upload System

## Overview

This document describes all Edge Functions (API endpoints) available in the system.

**Base URL:** `https://your-project.supabase.co/functions/v1`

**Authentication:** All endpoints (except login) require Bearer token in Authorization header:
```
Authorization: Bearer <token>
```

---

## Authentication

### POST /login

Authenticate user and get session token.

**Request:**
```json
{
  "employee_name": "string",
  "employee_code": "string"
}
```

**Response:**
```json
{
  "success": true,
  "user": {
    "id": "uuid",
    "employee_name": "string",
    "role": "staff|supervisor|admin",
    "assigned_folder_id": "uuid|null"
  },
  "token": "string"
}
```

**Errors:**
- 400: Missing fields
- 401: Invalid credentials

---

## File Upload

### POST /upload (action: initialize)

Initialize resumable upload session.

**Permissions:** All authenticated users

**Request:**
```json
{
  "action": "initialize",
  "file_name": "string",
  "file_size": number,
  "folder_id": "uuid",
  "description": "string|optional"
}
```

**Response:**
```json
{
  "success": true,
  "upload_id": "uuid",
  "session_url": "string",
  "file_name": "string"
}
```

**Errors:**
- 400: Invalid input or file too large (>5GB)
- 403: Staff uploading to unassigned folder
- 503: Google Drive not connected

### POST /upload (action: complete)

Mark upload as complete after all chunks uploaded.

**Request:**
```json
{
  "action": "complete",
  "upload_id": "uuid",
  "drive_file_id": "string"
}
```

**Response:**
```json
{
  "success": true,
  "upload": { ...upload_record }
}
```

---

## Upload Management

### POST /resume

Resume interrupted upload.

**Permissions:** Staff (own uploads), Supervisor/Admin (all)

**Request:**
```json
{
  "upload_id": "uuid"
}
```

**Response:**
```json
{
  "success": true,
  "session_url": "string",
  "bytes_uploaded": number,
  "file_size": number
}
```

**Errors:**
- 404: Upload not found
- 400: Upload already completed or no session

### POST /rename

Rename completed upload.

**Permissions:** Staff (own files), Supervisor/Admin (all)

**Request:**
```json
{
  "upload_id": "uuid",
  "new_file_name": "string"
}
```

**Response:**
```json
{
  "success": true,
  "upload": { ...updated_record }
}
```

**Errors:**
- 404: Upload not found
- 403: Unauthorized
- 400: Only completed uploads can be renamed

### POST /delete

Delete file from Drive and database.

**Permissions:**
- Staff: Own files within 1 hour of upload
- Supervisor/Admin: Any file

**Request:**
```json
{
  "upload_id": "uuid"
}
```

**Response:**
```json
{
  "success": true,
  "message": "File deleted successfully"
}
```

**Errors:**
- 404: Upload not found
- 403: Unauthorized (staff after 1 hour or other's files)

---

## Data Retrieval

### POST /get-uploads

Get uploads list with role-based filtering.

**Permissions:** All authenticated users

**Request:**
```json
{
  "uploader_id": "uuid|optional",
  "status": "pending|uploading|completed|failed|optional",
  "my_uploads": boolean|optional
}
```

**Response:**
```json
[
  {
    "id": "uuid",
    "file_name": "string",
    "file_size": number,
    "drive_file_id": "string",
    "uploaded_by": "uuid",
    "uploader_name": "string",
    "upload_status": "string",
    "description": "string",
    "created_at": "timestamp",
    "completed_at": "timestamp|null"
  }
]
```

**Note:** Staff automatically see only their own uploads

### POST /get-folders

Get accessible folders.

**Permissions:** All authenticated users

**Response:**
```json
[
  {
    "id": "uuid",
    "drive_folder_id": "string",
    "display_name": "string",
    "parent_folder_id": "uuid|null"
  }
]
```

**Note:** Staff see only assigned folder

### POST /get-users

Get users list.

**Permissions:** Supervisor, Admin

**Response:**
```json
[
  {
    "id": "uuid",
    "employee_name": "string",
    "role": "string",
    "assigned_folder_id": "uuid|null",
    "is_active": boolean,
    "created_at": "timestamp"
  }
]
```

---

## Administration

### POST /sync-folders

Sync Google Drive folders to database.

**Permissions:** Supervisor, Admin

**Response:**
```json
{
  "success": true,
  "folders_synced": number,
  "message": "string"
}
```

### POST /create-user

Create new user.

**Permissions:**
- Admin: Can create supervisors
- Supervisor: Can create staff only

**Request:**
```json
{
  "employee_name": "string",
  "employee_code": "string",
  "role": "staff|supervisor",
  "assigned_folder_id": "uuid|null|optional"
}
```

**Response:**
```json
{
  "success": true,
  "user": {
    "id": "uuid",
    "employee_name": "string",
    "role": "string",
    "created_at": "timestamp"
  }
}
```

**Errors:**
- 400: Employee name already exists
- 403: Insufficient permissions

### POST /get-quota

Get Google Drive storage quota.

**Permissions:** Admin only

**Response:**
```json
{
  "success": true,
  "usage": number,
  "limit": number,
  "usage_in_drive": number,
  "usage_in_trash": number
}
```

---

## Google OAuth

### POST /google-oauth (action: get_auth_url)

Get OAuth authorization URL.

**Permissions:** Admin only

**Request:**
```json
{
  "action": "get_auth_url"
}
```

**Response:**
```json
{
  "success": true,
  "auth_url": "string",
  "state": "string"
}
```

### POST /google-oauth (action: exchange_code)

Exchange authorization code for tokens.

**Permissions:** Admin only

**Request:**
```json
{
  "action": "exchange_code",
  "code": "string",
  "state": "string"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Google Drive connected successfully",
  "expires_at": "timestamp"
}
```

### POST /google-oauth (action: get_status)

Check OAuth connection status.

**Permissions:** Admin only

**Request:**
```json
{
  "action": "get_status"
}
```

**Response:**
```json
{
  "success": true,
  "connected": boolean,
  "expires_at": "timestamp|optional",
  "connected_at": "timestamp|optional"
}
```

### POST /google-oauth (action: refresh_token)

Manually refresh OAuth token.

**Permissions:** Admin only

**Request:**
```json
{
  "action": "refresh_token"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Token refreshed successfully",
  "expires_at": "timestamp"
}
```

---

## Error Responses

All endpoints return errors in this format:

```json
{
  "success": false,
  "error": "Error message description"
}
```

### Common HTTP Status Codes

- **200** - Success
- **400** - Bad Request (invalid input)
- **401** - Unauthorized (not authenticated)
- **403** - Forbidden (insufficient permissions)
- **404** - Not Found
- **500** - Internal Server Error
- **503** - Service Unavailable (Google Drive not connected)

---

## Rate Limiting

No rate limiting currently implemented. Consider adding if needed.

## CORS

All endpoints support CORS with:
- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Headers: authorization, x-client-info, apikey, content-type`

---

## Security Notes

1. **Never expose OAuth tokens** - They're stored securely in Supabase and never sent to frontend
2. **All Drive operations go through backend** - Frontend never directly calls Google APIs
3. **Permission enforcement** - All checks happen server-side, not client-side
4. **Bcrypt password hashing** - Employee codes are never stored as plaintext
5. **Audit logging** - All actions are logged for compliance and debugging

---

## Testing with cURL

### Login Example
```bash
curl -X POST https://your-project.supabase.co/functions/v1/login \
  -H "Content-Type: application/json" \
  -d '{
    "employee_name": "Admin",
    "employee_code": "password123"
  }'
```

### Upload Initialize Example
```bash
curl -X POST https://your-project.supabase.co/functions/v1/upload \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "action": "initialize",
    "file_name": "test-video.mp4",
    "file_size": 1048576,
    "folder_id": "uuid-here",
    "description": "Test upload"
  }'
```

---

**API Version:** 1.0  
**Last Updated:** December 2025
