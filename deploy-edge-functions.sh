#!/bin/bash

# Check if Supabase CLI is installed
if ! command -v supabase &> /dev/null; then
    echo "❌ Supabase CLI is not installed. Please install it first:"
    echo "   brew install supabase/tap/supabase"
    exit 1
fi

echo "🚀 Deploying Supabase Edge Functions..."

# Deploy all Edge Functions
echo "📦 Deploying create-user-profile..."
supabase functions deploy create-user-profile

echo "📦 Deploying update-user-profile..."
supabase functions deploy update-user-profile

echo "📦 Deploying create-course..."
supabase functions deploy create-course

echo "📦 Deploying get-user-courses..."
supabase functions deploy get-user-courses

echo "📦 Deploying get-dashboard-stats..."
supabase functions deploy get-dashboard-stats

echo "📦 Deploying health-check..."
supabase functions deploy health-check

echo "📦 Deploying get-notifications..."
supabase functions deploy get-notifications

echo "📦 Deploying get-users..."
supabase functions deploy get-users

echo "📦 Deploying get-students..."
supabase functions deploy get-students

echo "📦 Deploying get-instructors..."
supabase functions deploy get-instructors

echo "📦 Deploying test-connection..."
supabase functions deploy test-connection

echo "📦 Deploying enroll-student-in-course..."
supabase functions deploy enroll-student-in-course

echo "📦 Deploying create-notification..."
supabase functions deploy create-notification

echo "✅ All Edge Functions deployed successfully!"
echo "🌐 You can view them in the Supabase Dashboard:"
echo "   https://supabase.com/dashboard/project/fqyzfpbrlkenhrnnlalb/functions"
