#!/bin/bash
# ============================================================================
# API ENDPOINT TESTING SCRIPT
# ============================================================================
# Test pricing system endpoints for production readiness
# Usage: ./test-api-endpoints.sh <supabase-project-ref> [jwt-token] [tenant-id]
# ============================================================================

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

PROJECT_REF=${1:-"your-project-ref"}
JWT_TOKEN=${2:-""}
TENANT_ID=${3:-""}
BASE_URL="https://${PROJECT_REF}.functions.supabase.co"

echo -e "${BLUE}🧪 Testing EdVerse Pricing API Endpoints${NC}"
echo -e "${BLUE}======================================${NC}"
echo "Project: $PROJECT_REF"
echo "Base URL: $BASE_URL"
echo ""

# ============================================================================
# Test 1: Public Pricing Endpoint (No Auth Required)
# ============================================================================

echo -e "${YELLOW}📋 Test 1: Get Pricing (Public)${NC}"
echo "GET $BASE_URL/get-pricing?currency=USD&period=month"

response=$(curl -s -w "\nHTTP_STATUS:%{http_code}\nTIME_TOTAL:%{time_total}" \
  "$BASE_URL/get-pricing?currency=USD&period=month")

http_status=$(echo "$response" | grep "HTTP_STATUS:" | cut -d: -f2)
time_total=$(echo "$response" | grep "TIME_TOTAL:" | cut -d: -f2)
json_response=$(echo "$response" | sed '/HTTP_STATUS:/,$d')

if [ "$http_status" = "200" ]; then
  echo -e "${GREEN}✅ SUCCESS${NC} (${time_total}s)"
  
  # Parse and display key info
  if command -v jq >/dev/null 2>&1; then
    plan_count=$(echo "$json_response" | jq '.plans | length')
    currency=$(echo "$json_response" | jq -r '.currency')
    period=$(echo "$json_response" | jq -r '.period')
    echo "   Plans returned: $plan_count"
    echo "   Currency: $currency"
    echo "   Period: $period"
    
    # Show first plan details
    if [ "$plan_count" -gt 0 ]; then
      first_plan=$(echo "$json_response" | jq -r '.plans[0] | "\(.plan_name): \(.amount_cents/100) \(.currency)/\(.period)"')
      echo "   First plan: $first_plan"
    fi
  else
    echo "   Response: ${json_response:0:100}..."
  fi
  
  # Test ETag caching
  etag=$(curl -s -I "$BASE_URL/get-pricing?currency=USD&period=month" | grep -i etag | cut -d: -f2 | tr -d '\r\n ')
  if [ -n "$etag" ]; then
    echo -e "   ${GREEN}✅ ETag present:${NC} $etag"
    
    # Test ETag validation
    cached_response=$(curl -s -w "%{http_code}" -H "If-None-Match: $etag" "$BASE_URL/get-pricing?currency=USD&period=month")
    if [ "$cached_response" = "304" ]; then
      echo -e "   ${GREEN}✅ ETag caching working${NC} (304 Not Modified)"
    else
      echo -e "   ${YELLOW}⚠️  ETag caching issue${NC} (got $cached_response, expected 304)"
    fi
  else
    echo -e "   ${YELLOW}⚠️  No ETag header found${NC}"
  fi
else
  echo -e "${RED}❌ FAILED${NC} (HTTP $http_status)"
  echo "$json_response"
fi

echo ""

# ============================================================================
# Test 2: Input Validation
# ============================================================================

echo -e "${YELLOW}🔍 Test 2: Input Validation${NC}"

# Test invalid currency
echo "Testing invalid currency..."
response=$(curl -s -w "%{http_code}" "$BASE_URL/get-pricing?currency=INVALID&period=month")
if [[ "$response" =~ 400$ ]]; then
  echo -e "${GREEN}✅ Currency validation working${NC}"
else
  echo -e "${RED}❌ Currency validation failed${NC} (got ${response: -3})"
fi

# Test invalid period
echo "Testing invalid period..."
response=$(curl -s -w "%{http_code}" "$BASE_URL/get-pricing?currency=USD&period=invalid")
if [[ "$response" =~ 400$ ]]; then
  echo -e "${GREEN}✅ Period validation working${NC}"
else
  echo -e "${RED}❌ Period validation failed${NC} (got ${response: -3})"
fi

# Test invalid region
echo "Testing invalid region..."
response=$(curl -s -w "%{http_code}" "$BASE_URL/get-pricing?currency=USD&period=month&region=INVALID")
if [[ "$response" =~ 400$ ]]; then
  echo -e "${GREEN}✅ Region validation working${NC}"
else
  echo -e "${RED}❌ Region validation failed${NC} (got ${response: -3})"
fi

echo ""

# ============================================================================
# Test 3: Access + Subscription Creation (Requires Auth)
# ============================================================================

echo -e "${YELLOW}💳 Test 3: Start Subscription (Auth Required)${NC}"

if [ -z "$JWT_TOKEN" ]; then
  echo -e "${YELLOW}⚠️  Skipping subscription tests - no JWT token provided${NC}"
  echo "   To test subscription creation, provide a JWT token as second argument:"
  echo "   ./test-api-endpoints.sh $PROJECT_REF <jwt-token>"
else
  echo "GET $BASE_URL/get-access-data"
  access=$(curl -s -w "%{http_code}" -H "Authorization: Bearer $JWT_TOKEN" "$BASE_URL/get-access-data")
  echo "Access response HTTP: ${access: -3}"
  echo "POST $BASE_URL/start-subscription"
  
  # Test without auth (should fail)
  echo "Testing without authorization..."
  response=$(curl -s -w "%{http_code}" -X POST "$BASE_URL/start-subscription" \
    -H "Content-Type: application/json" \
    -d '{"tenant_id":"test","plan_key":"starter"}')
  
  if [[ "$response" =~ 401$ ]]; then
    echo -e "${GREEN}✅ Authorization required${NC}"
  else
    echo -e "${RED}❌ Should require authorization${NC} (got ${response: -3})"
  fi
  
  # Test with auth but invalid data
  echo "Testing input validation..."
  response=$(curl -s -w "%{http_code}" -X POST "$BASE_URL/start-subscription" \
    -H "Authorization: Bearer $JWT_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"tenant_id":"invalid","plan_key":"invalid"}')
  
  if [[ "$response" =~ (400|403|404)$ ]]; then
    echo -e "${GREEN}✅ Input validation working${NC} (HTTP ${response: -3})"
  else
    echo -e "${YELLOW}⚠️  Unexpected response${NC} (HTTP ${response: -3})"
    echo "   This might be expected if test tenant doesn't exist"
  fi
fi

echo ""

# ============================================================================
# Test 4: Performance & Caching
# ============================================================================

echo -e "${YELLOW}⚡ Test 4: Performance & Caching${NC}"

echo "Testing response times (5 requests)..."
total_time=0
for i in {1..5}; do
  time=$(curl -s -w "%{time_total}" -o /dev/null "$BASE_URL/get-pricing?currency=USD&period=month")
  total_time=$(echo "$total_time + $time" | bc -l 2>/dev/null || echo "$total_time")
  echo "   Request $i: ${time}s"
done

if command -v bc >/dev/null 2>&1; then
  avg_time=$(echo "scale=3; $total_time / 5" | bc)
  echo "   Average: ${avg_time}s"
  
  if (( $(echo "$avg_time < 0.5" | bc -l) )); then
    echo -e "${GREEN}✅ Performance good${NC} (< 500ms average)"
  elif (( $(echo "$avg_time < 1.0" | bc -l) )); then
    echo -e "${YELLOW}⚠️  Performance acceptable${NC} (< 1s average)"
  else
    echo -e "${RED}❌ Performance poor${NC} (> 1s average)"
  fi
fi

echo ""

# ============================================================================
# Test 5: Different Currencies and Regions
# ============================================================================

echo -e "${YELLOW}🌍 Test 5: Multi-Currency & Regional${NC}"

# Test different currencies
for currency in EUR GBP INR; do
  echo "Testing currency: $currency"
  response=$(curl -s -w "%{http_code}" "$BASE_URL/get-pricing?currency=$currency&period=month")
  if [[ "$response" =~ 200$ ]]; then
    echo -e "   ${GREEN}✅ $currency supported${NC}"
  else
    echo -e "   ${YELLOW}⚠️  $currency not available${NC} (HTTP ${response: -3})"
  fi
done

# Test different regions
for region in US EU IN GB; do
  echo "Testing region: $region"
  response=$(curl -s -w "%{http_code}" "$BASE_URL/get-pricing?currency=USD&period=month&region=$region")
  if [[ "$response" =~ 200$ ]]; then
    echo -e "   ${GREEN}✅ $region supported${NC}"
  else
    echo -e "   ${RED}❌ $region failed${NC} (HTTP ${response: -3})"
  fi
done

echo ""

# ============================================================================
# Summary
# ============================================================================

echo -e "${BLUE}📊 Test Summary${NC}"
echo -e "${BLUE}===============${NC}"
echo -e "${GREEN}✅ Completed API endpoint testing${NC}"
echo ""
echo "Next steps:"
echo "1. Review any warnings or failures above"
echo "2. Test with actual tenant data and JWT tokens"
echo "3. Monitor response times in production"
echo "4. Set up automated health checks"
echo ""
echo "For production deployment, see: PRODUCTION_DEPLOYMENT_CHECKLIST.md"
