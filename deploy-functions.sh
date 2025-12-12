#!/bin/bash

# ============================================================================
# Supabase Functions Deployment Script
# ============================================================================
# This script deploys all Edge Functions to Supabase
# Run after: supabase login && supabase link --project-ref YOUR_PROJECT_REF
# ============================================================================

echo "🚀 Deploying Supabase Edge Functions..."
echo ""

# Array of all functions
functions=(
    "login"
    "upload"
    "resume"
    "rename"
    "delete"
    "sync-folders"
    "google-oauth"
    "get-uploads"
    "get-folders"
    "get-users"
    "create-user"
    "get-quota"
)

# Counter for tracking
total=${#functions[@]}
success=0
failed=0

# Deploy each function
for func in "${functions[@]}"; do
    echo "📦 Deploying $func..."
    
    if supabase functions deploy "$func" --no-verify-jwt; then
        echo "✅ $func deployed successfully"
        ((success++))
    else
        echo "❌ $func deployment failed"
        ((failed++))
    fi
    
    echo ""
done

# Summary
echo "============================================"
echo "📊 Deployment Summary"
echo "============================================"
echo "Total functions: $total"
echo "✅ Successful: $success"
echo "❌ Failed: $failed"
echo "============================================"

if [ $failed -eq 0 ]; then
    echo ""
    echo "🎉 All functions deployed successfully!"
    echo ""
    echo "Next steps:"
    echo "1. Set Google OAuth secrets:"
    echo "   supabase secrets set GOOGLE_CLIENT_ID=your_client_id"
    echo "   supabase secrets set GOOGLE_CLIENT_SECRET=your_client_secret"
    echo "   supabase secrets set GOOGLE_REDIRECT_URI=your_redirect_uri"
    echo ""
    echo "2. Run the database schema:"
    echo "   psql -h db.PROJECT_REF.supabase.co -U postgres -d postgres -f supabase/schema.sql"
    echo ""
    echo "3. Create your first admin user (see DEPLOYMENT.md)"
    echo ""
else
    echo ""
    echo "⚠️  Some functions failed to deploy."
    echo "Please check the errors above and try again."
    echo ""
fi
