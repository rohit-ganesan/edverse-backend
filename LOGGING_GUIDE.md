# Logging Guide - Phase 1 Implementation

## Backend Logging

### Database Functions & Triggers

All logging uses PostgreSQL `RAISE NOTICE` and `RAISE WARNING` statements. Logs appear in Supabase logs.

**Log Prefix**: `[JWT_SYNC]`

**Key Log Points**:

1. **`compute_user_access()`**:
   - Logs computed access data: role, plan, tenant_id, features count
   - Format: `[JWT_SYNC] Computed access for user {id}: role={role}, plan={plan}, tenant_id={id}, features_count={count}`

2. **`sync_jwt_metadata()`**:
   - Logs sync start: `[JWT_SYNC] Starting JWT metadata sync for user {id}`
   - Logs successful sync: `[JWT_SYNC] Successfully initiated JWT sync for user {id} (role={role}, plan={plan}, tenant={id})`
   - Logs errors: `[JWT_SYNC] Failed to call Edge Function for user {id}: {error}`

3. **Triggers**:
   - `trigger_sync_jwt_on_membership_insert`: Logs when new membership is created
   - `trigger_sync_jwt_on_membership_update`: Logs role/status/tenant changes
   - `trigger_sync_jwt_on_membership_delete`: Logs when membership is deleted
   - `trigger_sync_jwt_on_plan_change`: Logs plan changes and member count

**Viewing Logs**:
- Supabase Dashboard → Logs → Database Logs
- Filter by `[JWT_SYNC]` prefix

### Edge Function Logging

**File**: `supabase/functions/sync-jwt-metadata/index.ts`

**Log Prefix**: `[JWT_SYNC]`

**Key Log Points**:

1. **Function Entry**:
   ```typescript
   console.log('[JWT_SYNC] Edge Function called:', { method, url, timestamp });
   ```

2. **Request Processing**:
   ```typescript
   console.log('[JWT_SYNC] Processing sync request:', { user_id, role, plan, tenant_id, features_count });
   ```

3. **Success**:
   ```typescript
   console.log('[JWT_SYNC] Successfully updated JWT metadata:', { user_id, role, plan, tenant_id, timestamp });
   ```

4. **Errors**:
   ```typescript
   console.error('[JWT_SYNC] Failed to update user metadata:', { user_id, error, code });
   ```

**Viewing Logs**:
- Supabase Dashboard → Logs → Edge Functions
- Filter by function name: `sync-jwt-metadata`

## Frontend Logging

### AccessContext

**File**: `src/context/AccessContext.tsx`

**Uses**: `logger` utility from `src/lib/logger.ts`

**Key Log Points**:

1. **Loading Access Data**:
   - `[AccessContext] Loading access data from JWT`
   - `[AccessContext] No user session - setting default (guest) access`

2. **JWT Metadata Extraction**:
   - `[AccessContext] JWT app_metadata` (debug level - shows full metadata)
   - `[AccessContext] Extracted access data` (info level - shows parsed data)

3. **State Updates**:
   - `[AccessContext] Access state updated successfully`

4. **Auth State Changes**:
   - `[AccessContext] Auth state changed` (shows event type)
   - `[AccessContext] JWT updated - reloading access data`
   - `[AccessContext] User signed out - resetting to default access`

**Viewing Logs**:
- Browser DevTools → Console
- Filter by `[AccessContext]` prefix

### useAccessCheck Hook

**File**: `src/hooks/useAccessCheck.ts`

**Key Log Points**:

1. **Access Checks**:
   - `[useAccessCheck] Plan check failed` (when plan insufficient)
   - `[useAccessCheck] Feature not available` (when feature missing)
   - `[useAccessCheck] Capability not available` (when capability missing)
   - `[useAccessCheck] Access granted` (when access allowed)

**Viewing Logs**:
- Browser DevTools → Console
- Filter by `[useAccessCheck]` prefix

## Logger Utility

**File**: `src/lib/logger.ts`

Centralized logging that:
- Only logs in development mode (except errors)
- Provides consistent format: `[PREFIX] message`
- Supports: `log`, `info`, `warn`, `error`, `debug`

**Usage**:
```typescript
import { logger } from '../lib/logger';

logger.info('User logged in', { userId });
logger.error('Failed to load data', error);
logger.debug('Debug info', { data });
```

## Log Levels

### Backend (PostgreSQL)
- `RAISE NOTICE` - Informational (always logged)
- `RAISE WARNING` - Warnings (always logged)

### Frontend
- `logger.info()` - Important events (dev only)
- `logger.debug()` - Detailed debugging (dev only)
- `logger.error()` - Errors (always logged)
- `logger.warn()` - Warnings (dev only)

## Testing Logging

### Backend Test

```sql
-- Test JWT sync manually
SELECT sync_jwt_for_user('user-id-here');

-- Check logs in Supabase Dashboard → Logs → Database Logs
```

### Frontend Test

1. Open browser DevTools → Console
2. Sign in/out to see auth state change logs
3. Check JWT metadata extraction logs
4. Try accessing features to see access check logs

## Production Considerations

- Frontend logs are automatically disabled in production (except errors)
- Backend logs are always available in Supabase Dashboard
- Consider adding log aggregation service for production
- Sensitive data should not be logged (passwords, tokens, etc.)
