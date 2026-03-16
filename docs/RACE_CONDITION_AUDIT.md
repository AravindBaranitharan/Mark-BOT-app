# Race Condition Audit Report

## Overview
This document identifies potential race condition issues throughout the application and recommends fixes.

## ✅ Fixed Issues

### 1. Posting Date Counter (FIXED)
- **Location**: `src/app/api/clients/[id]/posting-records/assign-date/route.ts`
- **Issue**: Counter calculation without atomic operations
- **Fix**: Implemented `ClientPostingMonthCounter` table with atomic transactions
- **Status**: ✅ Fixed

---

## ⚠️ Potential Race Condition Issues

### 1. Client Inventory Videos Sync
**Location**: `src/app/api/reels/route.ts` - `syncClientInventory()`

**Issue**:
```typescript
async function syncClientInventory(clientId: string) {
  const stashedCount = await prisma.reel.count({ ... });
  await prisma.client.update({
    where: { id: clientId },
    data: { inventoryVideos: stashedCount },
  });
}
```

**Problem**: 
- Non-atomic: Count then update
- If multiple reels are created/updated/deleted simultaneously, the count could be incorrect
- Called multiple times in parallel for different clients

**Recommendation**:
- Use database-level aggregation: `UPDATE clients SET inventoryVideos = (SELECT COUNT(*) FROM reels WHERE ...)`
- Or use a counter table similar to posting counter
- Or wrap in transaction with proper locking

**Priority**: Medium (inventory count accuracy)

---

### 2. Attendance Record Creation
**Location**: `src/app/api/attendance/route.ts` - POST handler

**Issue**:
```typescript
const existingAttendance = await prisma.attendance.findUnique({ ... });
if (existingAttendance) {
  attendance = await prisma.attendance.update({ ... });
} else {
  attendance = await prisma.attendance.create({ ... });
}
```

**Problem**:
- Check-then-act pattern without transaction
- Two simultaneous requests for same user+date could both see "no record" and both try to create
- Could cause unique constraint violation or duplicate records

**Recommendation**:
- Use `upsert` instead of findUnique + create/update
- Or wrap in transaction with proper error handling

**Priority**: High (data integrity)

---

### 3. Shoot Creation - Duplicate Check
**Location**: `src/app/api/shoots/route.ts` - POST handler

**Issue**:
```typescript
const existingDuplicate = await prisma.shoot.findFirst({ ... });
if (existingDuplicate) {
  return error;
}
// ... then creates shoot
const shoot = await prisma.shoot.create({ ... });
```

**Problem**:
- Check-then-act pattern
- Two simultaneous requests could both pass duplicate check and both create shoots
- Time-of-check to time-of-use (TOCTOU) vulnerability

**Recommendation**:
- Use unique constraint in database: `@@unique([title, clientId, date])` (excluding cancelled)
- Or wrap check + create in transaction
- Handle unique constraint violation gracefully

**Priority**: Medium (duplicate prevention)

---

### 4. Posting Records Status Update - Counter Updates
**Location**: `src/app/api/posting-records/[id]/status/route.ts`

**Issue**:
```typescript
// Counter updates are done BEFORE the record update
if (record.status === "posting_date" && status !== "posted" && ...) {
  await prisma.clientPostingMonthCounter.updateMany({ ... });
}
// ... then update record
const updatedRecord = await prisma.clientPostingRecord.update({ ... });
```

**Problem**:
- Counter update and record update are not in the same transaction
- If record update fails, counter is already decremented (inconsistent state)
- If two status updates happen simultaneously, counter could be wrong

**Recommendation**:
- Wrap counter update + record update in a single transaction
- Use database-level triggers (if supported) for automatic counter updates
- Or use optimistic locking with version numbers

**Priority**: High (counter accuracy)

---

### 5. Posting Schedule Generation
**Location**: `src/app/api/posting-records/generate-month/route.ts`

**Issue**:
```typescript
for (const date of dates) {
  const record = await prisma.clientPostingRecord.upsert({ ... });
  records.push(record);
}
```

**Problem**:
- Multiple upserts in a loop without transaction
- If one fails, partial records are created
- If called simultaneously for same month, could create duplicates

**Recommendation**:
- Wrap all upserts in a single transaction
- Use `createMany` with `skipDuplicates: true` for better performance
- Add unique constraint handling

**Priority**: Medium (data consistency)

---

### 6. Reel Updates - Inventory Sync
**Location**: `src/app/api/reels/route.ts` - PUT handler

**Issue**:
```typescript
// Update multiple reels
await Promise.all(updates.map(...));
// Then sync inventory for affected clients
await Promise.all(
  affectedClientIds.map((clientId) => syncClientInventory(clientId))
);
```

**Problem**:
- Inventory sync happens after updates, not atomically
- If multiple reel updates happen simultaneously, inventory could be wrong
- No transaction wrapping the updates + sync

**Recommendation**:
- Use database triggers to auto-update inventory
- Or use counter table similar to posting counter
- Or wrap in transaction with proper locking

**Priority**: Medium (inventory accuracy)

---

### 7. Social Media Manager Assignment
**Location**: `src/app/api/social-media/managers/[managerId]/clients/route.ts`

**Issue**:
```typescript
const existingAssignment = await prisma.socialMediaManagerAssignment.findUnique({ ... });
if (existingAssignment) {
  assignment = await prisma.socialMediaManagerAssignment.update({ ... });
} else {
  assignment = await prisma.socialMediaManagerAssignment.create({ ... });
}
```

**Problem**:
- Check-then-act pattern
- Two simultaneous assignments could conflict
- However, `clientId` is unique, so `upsert` would be safer

**Recommendation**:
- Use `upsert` instead of findUnique + create/update
- Already has unique constraint, but upsert is cleaner

**Priority**: Low (unique constraint protects, but upsert is better)

---

## 🔒 Safe Patterns Found

### ✅ Good: Using Upsert
- `ClientPostingSchedule` creation uses `upsert` ✅
- `UserSidebarPreference` uses `upsert` ✅
- Most unique-constrained entities use upsert ✅

### ✅ Good: Using Transactions
- Posting date assignment uses transaction ✅
- Counter updates are atomic ✅

---

## 📋 Recommendations Summary

### High Priority (Fix Soon)
1. **Attendance Record Creation** - Use `upsert` or transaction
2. **Posting Status Updates** - Wrap counter + record update in transaction

### Medium Priority (Fix When Possible)
1. **Client Inventory Sync** - Use database aggregation or counter table
2. **Shoot Creation** - Add unique constraint or transaction
3. **Posting Records Generation** - Wrap in transaction
4. **Reel Updates** - Atomic inventory sync

### Low Priority (Nice to Have)
1. **Manager Assignment** - Use `upsert` for cleaner code

---

## Implementation Priority

1. **Immediate**: Fix attendance and posting status counter updates (high impact, easy fix)
2. **Short-term**: Fix inventory sync (medium impact, requires design decision)
3. **Long-term**: Add unique constraints and improve transaction usage throughout

---

## Testing Recommendations

1. **Load Testing**: Test concurrent requests for same resources
2. **Integration Tests**: Test race condition scenarios
3. **Database Constraints**: Add unique constraints where appropriate
4. **Monitoring**: Add logging for potential race condition scenarios
