# SSE Manual Testing Guide

## Quick Test Steps

### Prerequisites
- ✅ Redis is running and accessible
- ✅ `REDIS_URL` is set in `.env.local`
- ✅ Development server is running (`npm run dev`)

---

## Test 1: Activity Logs SSE

### Steps:
1. **Open Logs Page**
   - Navigate to `/logs` in your browser
   - Open DevTools → Network tab
   - Filter by "stream" or "EventSource"

2. **Verify Connection**
   - Should see connection to `/api/activity-logs/stream`
   - Status should be 200 (or pending for long connections)
   - Type should be "eventsource"

3. **Test Real-Time Updates**
   - Open another browser tab/window
   - Create a client or perform any action
   - **Expected**: Log should appear immediately in the logs page without refresh

4. **Check Console**
   - Should see "✅ Redis client connected" in server logs
   - Should see "✅ Redis subscriber connected" when SSE connects
   - No error messages

---

## Test 2: Dashboard Client Inventory SSE

### Steps:
1. **Open Dashboard**
   - Navigate to `/dashboard`
   - Open DevTools → Network tab
   - Filter by "stream"

2. **Verify Connection**
   - Should see connection to `/api/clients/stream`
   - Status should be 200

3. **Test Real-Time Updates**
   - Open another tab
   - Create/update/delete a client
   - **Expected**: Client list updates immediately in dashboard

---

## Test 3: Calendar/Shoots SSE

### Steps:
1. **Open Calendar**
   - Navigate to `/calendar`
   - Open DevTools → Network tab
   - Filter by "stream"

2. **Verify Connection**
   - Should see connection to `/api/shoots/stream?startDate=...&endDate=...`
   - Status should be 200

3. **Test Real-Time Updates**
   - Open another tab
   - Create/update/postpone a shoot
   - **Expected**: Calendar updates immediately

---

## Test 4: Pipeline/Tasks SSE

### Steps:
1. **Open Pipeline Page**
   - Navigate to `/pipeline`
   - Open DevTools → Network tab
   - Filter by "stream"

2. **Verify Connection**
   - Should see connection to `/api/pipeline/stream?userId=...`
   - Status should be 200

3. **Test Real-Time Updates**
   - Open another tab
   - Create/update a task
   - **Expected**: Task list updates immediately

---

## Test 5: Team Logs SSE

### Steps:
1. **Open Team Page**
   - Navigate to `/teams/[id]`
   - Scroll to "Recent Activity" section
   - Open DevTools → Network tab

2. **Verify Connection**
   - Should see connection to `/api/activity-logs/stream?teamId=...`
   - Status should be 200

3. **Test Real-Time Updates**
   - Open another tab
   - Perform an action for that team
   - **Expected**: Log appears immediately in team logs section

---

## Test 6: Attendance SSE

### Steps:
1. **Open Dashboard** (as team manager/member)
   - Navigate to `/dashboard`
   - Find attendance calendar card
   - Open DevTools → Network tab

2. **Verify Connection**
   - Should see connection to `/api/attendance/stream?month=...&userId=...`
   - Status should be 200

3. **Test Real-Time Updates**
   - Open another tab
   - Mark attendance for that user
   - **Expected**: Calendar updates immediately

---

## Verification Checklist

### ✅ Server Logs
Check your terminal where `npm run dev` is running:

```
✅ Redis client connected
✅ Redis subscriber connected
```

If you see these messages, Redis is working correctly.

### ✅ Browser DevTools - Network Tab

1. **Filter by "stream" or "EventSource"**
   - Should see active connections
   - Status: 200 or pending
   - Type: eventsource

2. **Click on EventSource connection**
   - Go to "Messages" tab
   - Should see:
     - Initial data message (`type: "initial"`)
     - Keep-alive messages (`: keepalive`)
     - Update messages when changes occur

### ✅ Browser DevTools - Console Tab

**Good Signs:**
- No connection errors
- No repeated "SSE connection failed" messages

**Warning Signs:**
- "SSE connection failed, falling back to polling" (means Redis might not be working)
- Repeated connection errors

---

## Testing Redis Pub/Sub Directly

### Test Publishing a Message

```bash
# In terminal 1: Subscribe to a channel
redis-cli SUBSCRIBE activity-logs:new

# In terminal 2: Publish a test message
redis-cli PUBLISH activity-logs:new '{"test": "message"}'

# Should see the message in terminal 1
```

### Test All Channels

```bash
# List all active channels
redis-cli PUBSUB CHANNELS

# Should see channels like:
# - activity-logs:new
# - clients:created
# - shoots:updated
# etc.
```

---

## Troubleshooting

### Issue: SSE Connection Fails Immediately

**Check:**
1. Is Redis running? `redis-cli ping` should return `PONG`
2. Is `REDIS_URL` set correctly in `.env.local`?
3. Check server logs for Redis connection errors

**Solution:**
- Start Redis: `redis-server` or `docker run -d -p 6379:6379 redis`
- Verify `REDIS_URL=redis://localhost:6379` in `.env.local`
- Restart dev server

---

### Issue: SSE Works But No Updates

**Check:**
1. Are events being published? Check server logs when creating/updating
2. Are you subscribed to the right channel?
3. Check browser console for parsing errors

**Solution:**
- Verify API routes are publishing events (check code)
- Check Redis pub/sub: `redis-cli PUBSUB CHANNELS`
- Check browser console for errors

---

### Issue: Multiple Connections

**Check:**
1. Component re-rendering causing reconnections
2. Missing cleanup in useEffect

**Solution:**
- Check useEffect dependencies
- Verify cleanup function is called
- Check for component re-mounts

---

## Expected Behavior

### ✅ Working Correctly:
- SSE connections established (check Network tab)
- Real-time updates appear instantly
- No polling requests (no repeated API calls)
- Server logs show Redis connections

### ⚠️ Fallback Mode (Redis Unavailable):
- App still works
- Falls back to polling
- Console shows "SSE connection failed, falling back to polling"
- Polling requests every 5 seconds

---

## Performance Verification

### Before SSE (Polling):
- Network tab shows repeated API calls every 5 seconds
- ~12 calls per minute per user

### After SSE:
- Network tab shows 1 EventSource connection
- No repeated polling calls
- Only initial fetch + real-time updates

---

## Success Criteria

✅ All SSE endpoints connect successfully  
✅ Real-time updates work for all streams  
✅ No polling when SSE is active  
✅ Graceful fallback when Redis unavailable  
✅ Server logs show Redis connections  
✅ No errors in browser console  

---

**Last Updated**: 2025-01-XX

