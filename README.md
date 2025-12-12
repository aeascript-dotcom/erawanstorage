# Footage Upload Web App

Production-ready internal web application for uploading large video footage to Google Drive with strict role-based permissions.

## Tech Stack

- **Frontend**: Vanilla HTML, CSS, JavaScript (no frameworks)
- **Backend**: Supabase (Database + Edge Functions)
- **Storage**: Google Drive (OAuth User-based)
- **Deployment**: Netlify

## Features

- ✅ Custom authentication with bcrypt password hashing
- ✅ Role-based access control (staff, supervisor, admin)
- ✅ Resumable uploads up to 5GB
- ✅ Google Drive integration via admin OAuth
- ✅ Comprehensive audit logging
- ✅ File preview and management
- ✅ Automatic filename conflict resolution

## User Roles

### Staff
- Upload 1 file at a time (max 5GB)
- View only their own files
- Rename/move/delete their own recent uploads
- Upload to assigned folders only

### Supervisor
- View all files in their scope
- Preview/play uploaded footage
- Rename/delete any file
- Assign folders to staff
- Manage staff passwords
- Trigger manual folder sync

### Admin
- Connect Google Drive via OAuth
- View Drive quota
- Add/remove supervisors
- View all audit logs

## Project Structure

```
/
├── index.html                  # Login page
├── upload.html                 # Staff upload page
├── dashboard.html              # Supervisor/admin dashboard
├── css/
│   └── styles.css              # Global styles (light modern theme)
├── js/
│   ├── auth.js                 # Authentication logic
│   ├── upload.js               # File upload with resumable support
│   ├── dashboard.js            # Dashboard functionality
│   ├── api.js                  # API client for Supabase Edge Functions
│   └── utils.js                # Utility functions
├── supabase/
│   ├── schema.sql              # Database schema
│   └── functions/              # Edge Functions
│       ├── login/
│       ├── upload/
│       ├── resume/
│       ├── rename/
│       ├── delete/
│       ├── sync-folders/
│       └── google-oauth/
├── netlify.toml                # Netlify configuration
└── .env.example                # Environment variables template
```

## Setup Instructions

### 1. Supabase Setup

1. Create a new Supabase project at https://supabase.com
2. Run the SQL schema:
   ```bash
   psql -h your-project.supabase.co -U postgres -d postgres -f supabase/schema.sql
   ```
3. Deploy Edge Functions:
   ```bash
   cd supabase/functions
   supabase functions deploy login
   supabase functions deploy upload
   supabase functions deploy resume
   supabase functions deploy rename
   supabase functions deploy delete
   supabase functions deploy sync-folders
   supabase functions deploy google-oauth
   ```

### 2. Google Cloud Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project
3. Enable Google Drive API
4. Create OAuth 2.0 credentials:
   - Application type: Web application
   - Authorized redirect URIs: `https://your-app.netlify.app/oauth-callback`
5. Download credentials and store in Supabase secrets:
   ```bash
   supabase secrets set GOOGLE_CLIENT_ID=your_client_id
   supabase secrets set GOOGLE_CLIENT_SECRET=your_client_secret
   ```

### 3. Environment Variables

Create `.env` file (not committed to git):

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_anon_key
```

### 4. Frontend Deployment (Netlify)

1. Connect your repository to Netlify
2. Configure build settings:
   - Build command: (leave empty)
   - Publish directory: `/`
3. Add environment variables in Netlify dashboard
4. Deploy

### 5. Initial Admin Setup

1. Manually insert the first admin user in Supabase:
   ```sql
   INSERT INTO users (employee_name, employee_code, role, is_active)
   VALUES ('Admin', '$2a$10$your_bcrypt_hash', 'admin', true);
   ```
   Generate bcrypt hash using: https://bcrypt-generator.com/
   
2. Admin logs in and connects Google Drive via OAuth
3. Admin creates supervisors
4. Supervisors create staff and assign folders

## Security Features

- ✅ Bcrypt password hashing (never plaintext)
- ✅ Backend permission enforcement
- ✅ OAuth tokens stored in Supabase secrets (never exposed to client)
- ✅ All Drive operations through Edge Functions
- ✅ Comprehensive audit logging
- ✅ Input validation and sanitization

## Google Drive Integration

- Admin authorizes Google Drive once
- Backend automatically handles token refresh
- All uploads use admin's OAuth token
- Files belong to admin's Drive account
- Automatic filename conflict resolution (filename_001.ext)

## Upload Flow

1. Staff selects assigned folder
2. Chooses file (max 5GB)
3. Adds optional description
4. Initiates resumable upload
5. Progress bar shows real-time status
6. Upload can be paused/resumed
7. Automatic retry on connection drop
8. Completion confirmation

## File Upload States

- **Preparing**: Initializing upload session
- **Uploading**: Active transfer
- **Paused**: User paused or connection lost
- **Resuming**: Reconnecting and continuing
- **Completed**: Successfully uploaded
- **Failed**: Error occurred (with message)

## Database Schema

### users
- employee_name, employee_code (hashed), role, assigned_folder_id, is_active

### uploads
- file_name, file_size, drive_file_id, drive_folder_id, uploaded_by, upload_status, description

### folders
- drive_folder_id, display_name, parent_folder_id

### upload_logs
- action, file_id, performed_by, timestamp, message

## Support

For internal support, contact the IT department.

## License

Internal use only. All rights reserved.