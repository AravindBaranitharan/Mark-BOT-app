# Director/PM Access – Analysis of Team Member Access

## What we changed (v2.54)

1. **Social Media Marketing screen**
   - `canEditAndCompleteDeadlines`: `team?.members?.some(...) ?? false` **OR** `isDirectorOrPM` → team members kept; Directors/PMs added. **No removal.**
   - `canPerformActions`: `isDirectorOrPM || userRole === UserRole.TEAM_MANAGER` → only role-based. **Risk:** Social media managers with role `TEAM_MEMBER` (not `TEAM_MANAGER`) may not get `canPerformActions` if they’re not in the role check. **Fix:** Include team membership so any member of the social media marketing team gets `canPerformActions`.

2. **Designing team screen**
   - `canEditAndCompleteDeadlines`: was hardcoded **`false`**; we set it to **`isDirectorOrPM`** only. **Removal:** Designers (team members) were never given edit/complete in that calendar; we only added it for Directors/PMs. So we didn’t remove existing designer access, but we also didn’t give designers the same ability. **Fix:** Set to `isDirectorOrPM || (team?.members?.some((m) => m.id === session?.user?.id) ?? false)` so both Directors/PMs and designing team members can edit/complete deadlines.
   - `canPerformActions`: `isDirectorOrPM || userRole === UserRole.TEAM_MANAGER`. **Risk:** Designers with role `TEAM_MEMBER` may not get `canPerformActions`. **Fix:** Include team membership so any member of the designing team gets `canPerformActions`.

3. **ClientInventorySection / DesignerClientInventorySection – `isAssignedToMe`**
   - Logic changed from `!showAllClients || (assignment === currentId)` to `showAllClients || (assignment === currentId)`.
   - For a **manager/designer** (`showAllClients` false): the list only contains their assigned clients, so `assignment === currentId` is true for all; **Remove** still shows for all their clients. **No removal.**
   - For **Directors/PMs** (`showAllClients` true): **Remove** now shows for all (intended). **No removal for team members.**

4. **Posting schedule panels**
   - We removed the “lock” message for Directors/PMs and show the form for everyone. Managers/designers already saw the form; we only added it for Directors/PMs. **No removal.**

5. **DELETE APIs**
   - We added an explicit allow for Director/PM; the assigned manager/designer was already allowed. **No removal.**

## Conclusion

- **Definite fix:** On the **Designing** screen, set `canEditAndCompleteDeadlines` so that **designing team members** can also edit/complete deadlines (in addition to Directors/PMs).
- **Safety fix:** On both screens, include **team membership** in `canPerformActions` so that any member of the respective team (social media marketing or designing) can perform actions, even if their role is `TEAM_MEMBER` rather than `TEAM_MANAGER`.

After these fixes, team members keep (or gain) their intended access, and Directors/PMs keep full access.
