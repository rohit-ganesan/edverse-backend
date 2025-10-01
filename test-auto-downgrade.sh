#!/bin/bash

# Test script for auto-downgrade system
# Usage: ./test-auto-downgrade.sh

echo "🔄 Testing Auto-Downgrade System"
echo "================================="

# Configuration
SUPABASE_URL="${SUPABASE_URL:-https://fqyzfpbrlkenhrnnlalb.supabase.co}"
SERVICE_ROLE_KEY="${SUPABASE_SERVICE_ROLE_KEY}"

if [ -z "$SERVICE_ROLE_KEY" ]; then
    echo "❌ Error: SUPABASE_SERVICE_ROLE_KEY environment variable not set"
    exit 1
fi

echo "📊 Step 1: Check current trial status"
echo "------------------------------------"

# Check tenants with trials
curl -s -X POST \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  "$SUPABASE_URL/rest/v1/rpc/get_tenants_with_trials" \
  -d '{}' | jq '.' || echo "Function not available, checking directly..."

echo ""
echo "🔧 Step 2: Create test data (expired trial)"
echo "------------------------------------------"

# Create a test tenant with expired trial
curl -s -X POST \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=minimal" \
  "$SUPABASE_URL/rest/v1/tenants" \
  -d '{
    "name": "Test School - Expired Trial",
    "plan": "starter",
    "status": "active",
    "trial_ends_at": "'$(date -u -d "1 day ago" +%Y-%m-%dT%H:%M:%S.%3NZ)'"
  }'

echo "✅ Test tenant created with expired trial"

echo ""
echo "🚀 Step 3: Trigger manual downgrade"
echo "-----------------------------------"

# Call the downgrade function
RESPONSE=$(curl -s -X POST \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  "$SUPABASE_URL/functions/v1/trigger-trial-downgrade")

echo "Response: $RESPONSE"

# Parse response
DOWNGRADED_COUNT=$(echo "$RESPONSE" | jq -r '.downgraded_count // 0')
SUCCESS=$(echo "$RESPONSE" | jq -r '.success // false')

if [ "$SUCCESS" = "true" ]; then
    echo "✅ Downgrade completed successfully"
    echo "📊 Downgraded $DOWNGRADED_COUNT tenants"
else
    echo "❌ Downgrade failed"
    echo "$RESPONSE" | jq '.error // .details'
fi

echo ""
echo "📋 Step 4: Check audit logs"
echo "--------------------------"

# Check audit logs
curl -s -X GET \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  "$SUPABASE_URL/rest/v1/audit_logs?event_type=eq.tenant_downgrade&order=created_at.desc&limit=5" | jq '.[] | {
    created_at: .created_at,
    description: .description,
    tenant_name: .metadata.tenant_name,
    previous_plan: .metadata.previous_plan,
    new_plan: .metadata.new_plan
  }'

echo ""
echo "🧹 Step 5: Cleanup test data"
echo "---------------------------"

# Clean up test tenant
curl -s -X DELETE \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  "$SUPABASE_URL/rest/v1/tenants?name=eq.Test School - Expired Trial"

echo "✅ Test data cleaned up"

echo ""
echo "🎉 Test completed!"
echo "=================="
