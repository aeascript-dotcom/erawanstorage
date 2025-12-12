# Quick Reference Card

## 🔐 User Roles & Permissions

| Action | Staff | Supervisor | Admin |
|--------|-------|------------|-------|
| Upload files | ✅ Own folder | ✅ Any folder | ✅ Any folder |
| View files | ✅ Own only | ✅ All | ✅ All |
| Rename files | ✅ Own | ✅ All | ✅ All |
| Delete files | ✅ Own (1hr) | ✅ All | ✅ All |
| Preview files | ❌ | ✅ | ✅ |
| Create users | ❌ | ✅ Staff only | ✅ All |
| Assign folders | ❌ | ✅ | ✅ |
| Sync folders | ❌ | ✅ | ✅ |
| Connect OAuth | ❌ | ❌ | ✅ |
| View logs | ❌ | ❌ | ✅ |
| View quota | ❌ | ❌ | ✅ |

## 📁 File Upload Limits

- **Max file size:** 5 GB
- **Files per upload:** 1
- **Upload method:** Resumable (chunk-based)
- **Chunk size:** 5 MB
- **Auto-retry:** Yes
- **Pause/Resume:** Yes

## 🔑 Default Admin Credentials

After running schema.sql, create admin:

```sql
-- Generate bcrypt hash at https://bcrypt-generator.com/
INSERT INTO users (employee_name, employee_code, role, is_active)
VALUES ('Admin', '$2a$10$YOUR_BCRYPT_HASH', 'admin', true);
```

**Default password example:** Admin@123 (⚠️ CHANGE IN PRODUCTION!)

## 🌐 URLs

- **Login:** `/index.html`
- **Staff Upload:** `/upload.html`
- **Dashboard:** `/dashboard.html`
- **OAuth Callback:** `/oauth-callback.html`
- **Local Dev Guide:** `/local-dev.html`

## 🗄️ Database Tables

```
users → stores employee accounts
  ├── employee_name (unique)
  ├── employee_code (bcrypt hashed)
  ├── role (staff|supervisor|admin)
  └── assigned_folder_id (for staff)

uploads → tracks all file uploads
  ├── file_name
  ├── file_size
  ├── drive_file_id
  ├── uploaded_by → users(id)
  └── upload_status

folders → Google Drive folder structure
  ├── drive_folder_id (from Google)
  ├── display_name
  └── parent_folder_id

upload_logs → audit trail
  ├── action
  ├── file_id → uploads(id)
  ├── performed_by → users(id)
  └── message

google_oauth_tokens → OAuth credentials
  ├── access_token
  ├── refresh_token
  ├── expires_at
  └── is_active (only 1 active)
```

## 🔧 Environment Variables

### Frontend (.env or _env.js)
```bash
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=eyJhbGc...
```

### Backend (Supabase Secrets)
```bash
GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxx
GOOGLE_REDIRECT_URI=https://your-app.com/oauth-callback
```

## 📡 API Endpoints

All at: `https://YOUR_PROJECT.supabase.co/functions/v1/`

### Authentication
- `POST /login` - Login user

### Uploads
- `POST /upload` (action: initialize) - Start upload
- `POST /upload` (action: complete) - Complete upload
- `POST /resume` - Resume upload
- `POST /get-uploads` - List uploads

### File Management
- `POST /rename` - Rename file
- `POST /delete` - Delete file

### Folders
- `POST /get-folders` - List folders
- `POST /sync-folders` - Sync from Drive

### Users
- `POST /get-users` - List users
- `POST /create-user` - Create user

### Admin
- `POST /google-oauth` - OAuth management
- `POST /get-quota` - Drive quota

## 🚀 Deployment Commands

```bash
# 1. Deploy Edge Functions
supabase login
supabase link --project-ref YOUR_REF
./deploy-functions.sh

# 2. Set Secrets
supabase secrets set GOOGLE_CLIENT_ID=xxx
supabase secrets set GOOGLE_CLIENT_SECRET=xxx
supabase secrets set GOOGLE_REDIRECT_URI=xxx

# 3. Run Schema
psql -h db.xxx.supabase.co -U postgres -f supabase/schema.sql

# 4. Deploy Frontend (Netlify)
git push origin main
# Or manually upload to Netlify
```

## 🐛 Common Issues

| Issue | Solution |
|-------|----------|
| Login fails | Check bcrypt hash, verify user is active |
| Upload fails | Verify OAuth connected, check quota |
| Can't see folders | Run folder sync from dashboard |
| 401 Unauthorized | Check token in localStorage, re-login |
| CORS errors | Verify Edge Functions deployed |
| OAuth fails | Check Client ID/Secret, redirect URI |

## 📊 Upload States

1. **pending** - Upload record created
2. **uploading** - Actively transferring chunks
3. **completed** - Upload successful
4. **failed** - Upload encountered error

## 🔍 Logs

All actions logged in `upload_logs`:
- login_success / login_failure
- upload / resume / delete / rename / move
- oauth_connected / oauth_refreshed
- folder_sync
- user_created / user_updated
- error (with details)

## ⚡ Quick Commands

```bash
# Start local server
python3 -m http.server 8888

# View Supabase logs
supabase functions logs login --tail

# Test login API
curl -X POST https://xxx.supabase.co/functions/v1/login \
  -H "Content-Type: application/json" \
  -d '{"employee_name":"Admin","employee_code":"password"}'

# Generate bcrypt hash (Node.js)
node -e "const bcrypt=require('bcrypt');console.log(bcrypt.hashSync('password',10))"
```

## 📞 Support Files

- **README.md** - Full overview
- **DEPLOYMENT.md** - Step-by-step deployment
- **API.md** - Complete API docs
- **PROJECT_SUMMARY.md** - Implementation details
- **local-dev.html** - Local development guide

## ✅ Pre-Launch Checklist

- [ ] Database schema applied
- [ ] All Edge Functions deployed
- [ ] Google OAuth configured
- [ ] Admin user created
- [ ] Environment variables set
- [ ] Google Drive connected
- [ ] Folders synced
- [ ] Test upload completed
- [ ] All roles tested
- [ ] Audit logs verified
- [ ] Quota monitoring working
- [ ] Error handling tested

## 🎯 Key Features

✅ Resumable uploads (pause/resume)  
✅ Chunk-based transfer (5MB chunks)  
✅ Auto filename conflict resolution  
✅ Role-based access control  
✅ Comprehensive audit logging  
✅ OAuth token auto-refresh  
✅ Real-time progress tracking  
✅ Secure password hashing  
✅ Server-side permission checks  
✅ Mobile responsive design  

---

**For detailed information, see full documentation files.**
