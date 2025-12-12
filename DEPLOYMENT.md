# Deployment Guide - Footage Upload Web App

This guide will walk you through deploying the complete footage upload system.

## Prerequisites

- Supabase account (https://supabase.com)
- Google Cloud account (https://console.cloud.google.com)
- Netlify account (https://netlify.com)
- Git repository

## Part 1: Supabase Setup

### 1.1 Create Supabase Project

1. Go to https://supabase.com
2. Click "New Project"
3. Fill in:
   - Project name: `footage-upload-system`
   - Database password: (generate strong password)
   - Region: (choose closest to your users)
4. Wait for project to be created

### 1.2 Run Database Schema

1. In Supabase dashboard, go to SQL Editor
2. Click "New Query"
3. Copy entire contents of `supabase/schema.sql`
4. Paste and click "Run"
5. Verify tables were created in Table Editor

### 1.3 Create First Admin User

1. Generate bcrypt hash for your admin password:
   - Go to https://bcrypt-generator.com/
   - Enter your desired password (e.g., "Admin@123")
   - Rounds: 10
   - Copy the generated hash

2. In SQL Editor, run:
```sql
INSERT INTO users (employee_name, employee_code, role, is_active)
VALUES ('Admin', 'YOUR_BCRYPT_HASH_HERE', 'admin', true);
```

### 1.4 Deploy Edge Functions

Install Supabase CLI:
```bash
npm install -g supabase
```

Login to Supabase:
```bash
supabase login
```

Link to your project:
```bash
supabase link --project-ref YOUR_PROJECT_REF
```

Deploy all functions:
```bash
supabase functions deploy login
supabase functions deploy upload
supabase functions deploy resume
supabase functions deploy rename
supabase functions deploy delete
supabase functions deploy sync-folders
supabase functions deploy google-oauth
supabase functions deploy get-uploads
supabase functions deploy get-folders
supabase functions deploy get-users
supabase functions deploy create-user
supabase functions deploy get-quota
```

### 1.5 Get Supabase Credentials

From your Supabase dashboard:
- Go to Settings → API
- Copy `Project URL` (SUPABASE_URL)
- Copy `anon public` key (SUPABASE_ANON_KEY)
- Copy `service_role` key (for Edge Functions)

## Part 2: Google Cloud Setup

### 2.1 Create Google Cloud Project

1. Go to https://console.cloud.google.com
2. Click "Select a project" → "New Project"
3. Project name: `footage-upload-oauth`
4. Click "Create"

### 2.2 Enable Google Drive API

1. In Google Cloud Console, go to "APIs & Services" → "Library"
2. Search for "Google Drive API"
3. Click "Enable"

### 2.3 Create OAuth Credentials

1. Go to "APIs & Services" → "Credentials"
2. Click "Create Credentials" → "OAuth client ID"
3. If prompted, configure OAuth consent screen:
   - User Type: Internal (if using Google Workspace) or External
   - App name: `Footage Upload System`
   - User support email: your email
   - Developer contact: your email
   - Scopes: Add `drive.file` and `drive.readonly`
   - Save and continue

4. Create OAuth client:
   - Application type: Web application
   - Name: `Footage Upload OAuth`
   - Authorized redirect URIs:
     - `https://your-app.netlify.app/oauth-callback`
     - `http://localhost:8888/oauth-callback` (for testing)
   - Click "Create"

5. Copy Client ID and Client Secret

### 2.4 Set Supabase Secrets

In terminal, run:
```bash
supabase secrets set GOOGLE_CLIENT_ID=your_client_id_here
supabase secrets set GOOGLE_CLIENT_SECRET=your_client_secret_here
supabase secrets set GOOGLE_REDIRECT_URI=https://your-app.netlify.app/oauth-callback
```

## Part 3: Frontend Deployment (Netlify)

### 3.1 Prepare Repository

1. Initialize git (if not already):
```bash
git init
git add .
git commit -m "Initial commit"
```

2. Push to GitHub/GitLab/Bitbucket

### 3.2 Deploy to Netlify

1. Go to https://app.netlify.com
2. Click "Add new site" → "Import an existing project"
3. Choose your Git provider
4. Select your repository
5. Build settings:
   - Build command: (leave empty)
   - Publish directory: `/`
6. Click "Deploy site"

### 3.3 Configure Environment Variables

In Netlify dashboard:
1. Go to Site settings → Build & deploy → Environment
2. Add environment variables:
   - `SUPABASE_URL`: your Supabase project URL
   - `SUPABASE_ANON_KEY`: your Supabase anon key

### 3.4 Create Environment File for Frontend

Create `public/_env.js` (this will be loaded by HTML):
```javascript
window.ENV = {
  SUPABASE_URL: 'https://your-project.supabase.co',
  SUPABASE_ANON_KEY: 'your_anon_key_here'
};
```

Add to HTML files (before other scripts):
```html
<script src="/_env.js"></script>
```

### 3.5 Update Google OAuth Redirect URI

1. Go back to Google Cloud Console
2. Update OAuth client redirect URI with your actual Netlify URL
3. Update Supabase secret:
```bash
supabase secrets set GOOGLE_REDIRECT_URI=https://your-actual-netlify-url.netlify.app/oauth-callback
```

## Part 4: Initial Configuration

### 4.1 First Login

1. Visit your deployed site
2. Login with admin credentials created in step 1.3

### 4.2 Connect Google Drive

1. After login, you'll be on the dashboard
2. In Admin Controls section, click "Connect Google Drive"
3. You'll be redirected to Google OAuth
4. Grant permissions
5. You'll be redirected back with confirmation

### 4.3 Sync Folders

1. In dashboard, click "Sync Folders from Google Drive"
2. This will import your Drive folder structure
3. Folders will now be available for assignment

### 4.4 Create Users

**Create Supervisor:**
1. Click "Add Supervisor"
2. Enter employee name and code (password)
3. Click "Add Supervisor"

**Create Staff:**
1. Have supervisor login
2. Supervisor can create staff and assign folders
3. Staff can now upload to assigned folders

## Part 5: Testing

### 5.1 Test Staff Upload

1. Logout admin
2. Login as staff user
3. Navigate to upload page
4. Select assigned folder
5. Choose a test file (max 5GB)
6. Add description
7. Click "Start Upload"
8. Monitor progress bar
9. Verify completion

### 5.2 Test Resumable Upload

1. Start an upload
2. Pause it
3. Close browser or refresh page
4. Resume upload
5. Verify it continues from where it stopped

### 5.3 Test Permissions

1. Staff trying to access other's files (should fail)
2. Staff trying to delete old files (should fail)
3. Supervisor viewing all files (should work)
4. Supervisor deleting any file (should work)

## Part 6: Monitoring

### 6.1 View Logs

Admin can view audit logs:
- All login attempts
- All upload activities
- All file operations
- OAuth token refreshes

### 6.2 Monitor Quota

Admin dashboard shows:
- Total storage used
- Storage limit
- Percentage used
- Real-time updates

## Troubleshooting

### Upload fails with "Google Drive not connected"
- Verify OAuth connection in admin dashboard
- Check if token is expired
- Reconnect Google Drive

### Functions return 401 Unauthorized
- Check Supabase environment variables
- Verify JWT token is being sent
- Check session in localStorage

### Can't see folders
- Run folder sync from dashboard
- Verify Google Drive API is enabled
- Check OAuth scopes include drive.readonly

### Upload stuck at 0%
- Check browser console for errors
- Verify file size is under 5GB
- Check network connection
- Verify Drive quota isn't exceeded

## Security Checklist

- ✅ All passwords are bcrypt hashed
- ✅ OAuth tokens stored securely in Supabase
- ✅ RLS policies enabled on all tables
- ✅ Permission checks in Edge Functions
- ✅ CSRF protection with OAuth state
- ✅ Input validation on all forms
- ✅ Audit logging for all actions
- ✅ HTTPS enforced (Netlify default)
- ✅ No secrets in frontend code

## Maintenance

### Regular Tasks

**Daily:**
- Monitor audit logs for suspicious activity

**Weekly:**
- Review storage quota
- Check for failed uploads

**Monthly:**
- Review user list and deactivate unused accounts
- Check OAuth token expiration

### Backup

Database is automatically backed up by Supabase (Point-in-Time Recovery)

For additional safety:
1. Export database periodically
2. Download critical files from Drive
3. Keep offline backup of user credentials

## Support

For issues or questions:
1. Check audit logs in admin dashboard
2. Review browser console for errors
3. Check Supabase Edge Function logs
4. Contact system administrator

---

**System is now fully deployed and operational!** 🎉
