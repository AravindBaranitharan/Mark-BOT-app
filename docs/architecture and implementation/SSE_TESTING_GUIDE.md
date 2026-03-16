# SSE Implementation Testing Guide

## Quick Start

### 1. Set Up Redis (Required for SSE)

**Option A: Local Redis (Development)**
```bash
# Install Redis (macOS)
brew install redis

# Start Redis
redis-server

# Or use Docker
docker run -d -p 6379:6379 redis:latest
```

**Option B: Upstash Redis (Production/Serverless)**
1. Sign up at https://upstash.com
2. Create a Redis database
3. Copy the REST URL and token
4. Add to `.env.local`:
```env
UPSTASH_REDIS_REST_URL=https://...
UPSTASH_REDIS_REST_TOKEN=...
```

**Option C: Test Without Redis**
- The app will work but will fall back to polling
- Check console for "SSE connection failed, falling back to polling" messages

### 2. Add Environment Variable

Add to `.env.local`:
```env
REDIS_URL=redis://localhost:6379
# OR for Upstash:
# UPSTASH_REDIS_REST_URL=...
# UPSTASH_REDIS_REST_TOKEN=...
```

### 3. Start the Application

```bash
npm run dev
```

---

## Testing Each SSE Stream

### Test 1: Activity Logs Stream

**Steps**:
1. Open the logs page (`/logs`)
2. Open browser DevTools → Network tab
3. Filter by "EventSource" or "stream"
4. Verify connection to `/api/activity-logs/stream`
5. In another tab, create a client or perform any action
6. Verify the log appears immediately in the logs page without refresh

**Expected Behavior**:
- ✅ SSE connection established (check Network tab)
- ✅ New logs appear instantly when created
- ✅ No polling requests (no 5-second intervals)

**Fallback Test**:
- Disable Redis or set invalid `REDIS_URL`
- Verify app still works (falls back to polling)
- Check console for fallback warning

---

### Test 2: Dashboard Client Inventory Stream

**Steps**:
1. Open the dashboard (`/dashboard`)
2. Open browser DevTools → Network tab
3. Filter by "EventSource" or "stream"
4. Verify connection to `/api/clients/stream`
5. In another tab, create/update/delete a client
6. Verify changes appear immediately in dashboard

**Expected Behavior**:
- ✅ SSE connection established
- ✅ Client list updates instantly
- ✅ No polling requests

---

### Test 3: Calendar/Shoots Stream

**Steps**:
1. Open the calendar page (`/calendar`)
2. Open browser DevTools → Network tab
3. Filter by "EventSource" or "stream"
4. Verify connection to `/api/shoots/stream?startDate=...&endDate=...`
5. In another tab, create/update/postpone a shoot
6. Verify calendar updates immediately

**Expected Behavior**:
- ✅ SSE connection established with date range
- ✅ Calendar events update instantly
- ✅ Month navigation works correctly

---

### Test 4: Team Logs Stream

**Steps**:
1. Open an individual team page (`/teams/[id]`)
2. Scroll to the "Recent Activity" section
3. Open browser DevTools → Network tab
4. Verify connection to `/api/activity-logs/stream?teamId=...`
5. In another tab, perform an action for that team
6. Verify log appears immediately in team logs section

**Expected Behavior**:
- ✅ SSE connection established with team filter
- ✅ Team logs update instantly
- ✅ Only shows logs for the specific team

---

### Test 5: Attendance Stream

**Steps**:
1. Open the dashboard (as team manager or team member)
2. Find the attendance calendar card
3. Open browser DevTools → Network tab
4. Verify connection to `/api/attendance/stream?month=...&userId=...`
5. In another tab, mark attendance for that user
6. Verify calendar updates immediately

**Expected Behavior**:
- ✅ SSE connection established with month filter
- ✅ Attendance calendar updates instantly
- ✅ Date clicks show correct attendance status

---

## Browser DevTools Checks

### Network Tab

1. **Filter by "stream" or "EventSource"**
   - Should see connections to `/api/*/stream` endpoints
   - Status should be 200 (or pending for long connections)
   - Type should be "eventsource"

2. **Check Message Flow**
   - Click on an EventSource connection
   - Go to "Messages" tab
   - Should see:
     - Initial data message (`type: "initial"`)
     - Keep-alive messages (`: keepalive`)
     - Update messages (`type: "update"` or `type: "new"`)

### Console Tab

1. **Check for Errors**
   - Should NOT see repeated connection errors
   - May see "SSE connection failed, falling back to polling" if Redis is unavailable (this is expected)

2. **Check for Warnings**
   - Should see "✅ Redis client connected" on server start
   - Should see "✅ Redis subscriber connected" when SSE endpoints are accessed

---

## Redis Connection Verification

### Check Redis is Running

```bash
# Test Redis connection
redis-cli ping
# Should return: PONG
```

### Check Redis Pub/Sub

```bash
# Subscribe to a channel (in one terminal)
redis-cli SUBSCRIBE activity-logs:new

# Publish a test message (in another terminal)
redis-cli PUBLISH activity-logs:new '{"test": "message"}'

# Should see the message in the first terminal
```

---

## Common Issues and Solutions

### Issue: SSE Connection Fails Immediately

**Symptoms**: EventSource closes immediately, falls back to polling

**Possible Causes**:
1. Redis not running or not accessible
2. Invalid `REDIS_URL`
3. CORS issues (unlikely with same-origin)

**Solutions**:
- Check Redis is running: `redis-cli ping`
- Verify `REDIS_URL` in `.env.local`
- Check server logs for Redis connection errors

---

### Issue: SSE Works But No Updates Received

**Symptoms**: Connection established but no real-time updates

**Possible Causes**:
1. Events not being published
2. Wrong channel subscription
3. Filter mismatch

**Solutions**:
- Check API route is publishing events (check server logs)
- Verify channel names match between publisher and subscriber
- Check query parameters match filters

---

### Issue: Multiple Connections

**Symptoms**: Multiple EventSource connections to same endpoint

**Possible Causes**:
1. Component re-rendering causing reconnections
2. Missing cleanup in useEffect

**Solutions**:
- Check useEffect dependencies
- Verify cleanup function is called
- Check for component re-mounts

---

### Issue: Memory Leaks

**Symptoms**: Browser becomes slow, many connections

**Possible Causes**:
1. EventSource not closing on unmount
2. Redis subscribers not unsubscribing

**Solutions**:
- Verify cleanup functions in useEffect
- Check server logs for connection counts
- Monitor Redis connection count

---

## Performance Verification

### Before SSE (Polling)
- Open Network tab
- Filter by API calls
- Should see repeated calls every 5 seconds
- Count: ~12 calls per minute per user

### After SSE
- Open Network tab
- Filter by "stream"
- Should see 1 connection per stream
- No repeated polling calls
- Only initial fetch + real-time updates

### Expected Reduction
- **Activity Logs**: 95% reduction in queries
- **Dashboard**: 95% reduction in queries
- **Calendar**: 80% reduction in queries
- **Overall**: 70-80% reduction in database load

---

## Production Checklist

Before deploying to production:

- [ ] Redis is set up and accessible
- [ ] `REDIS_URL` is configured in production environment
- [ ] Redis connection pooling is configured (if using serverless)
- [ ] Monitor Redis memory usage
- [ ] Set up Redis persistence (if needed)
- [ ] Configure Redis eviction policy
- [ ] Test SSE connections under load
- [ ] Monitor connection counts
- [ ] Set up alerts for Redis failures
- [ ] Document fallback behavior for team

---

## Monitoring

### Key Metrics to Track

1. **SSE Connection Count**
   - Monitor active EventSource connections
   - Alert if count exceeds expected limits

2. **Redis Memory Usage**
   - Monitor Redis memory
   - Alert if approaching limits

3. **Message Throughput**
   - Track messages published per second
   - Monitor for spikes

4. **Connection Errors**
   - Track SSE connection failures
   - Monitor fallback to polling rate

5. **Latency**
   - Measure time from event to UI update
   - Target: <100ms

---

## Conclusion

All SSE implementations are complete and ready for testing. The system gracefully falls back to polling if Redis is unavailable, ensuring the application continues to work in all scenarios.

**Next Steps**:
1. Set up Redis (local or cloud)
2. Test each SSE stream using this guide
3. Monitor performance improvements
4. Deploy to production with Redis configured

---

**Document Version**: 1.0  
**Last Updated**: 2025-01-XX

