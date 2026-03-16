# Weekly Team Tasks – Refreshing When Members or Tasks Change

The Weekly Team Tasks section shows one **card per team member** and **tasks** (daily todos) per card. Member list comes from `team.members` (fetched once when the team page loads); tasks update in **real time** via SSE (`/api/daily-todos/stream?teamId=...`).

**Gap:** When a **new member is added** (or a member is removed) from the content creation team, their card does not appear (or disappear) until the page is refreshed. Task assignments already update in real time.

This doc lists possible approaches and the recommended solution.

---

## Possible Approaches

### 1. Refetch when tab becomes visible (visibility API)

**How:** On the team page, listen for `document.visibilityState === "visible"` and call `fetchTeam()` so `team.members` is refreshed when the user returns to the tab.

**Pros:** No backend changes. Simple. Covers the common case: “I added someone in another tab / on another device, then came back to this tab.”

**Cons:** Does not update while the user stays on the same tab and someone else adds/removes a member.

---

### 2. Periodic polling

**How:** Refetch team every N minutes (e.g. 5) with `GET /api/teams/${teamId}`.

**Pros:** No new API. Eventually consistent.

**Cons:** Not instant. Extra requests even when nothing changed. Slightly more load.

---

### 3. SSE stream for team updates (real time)

**How:**

- Backend: When a member is **added** or **removed** (POST/DELETE in `/api/teams/[id]/members`), **publish** to Redis channel `teams:${teamId}` (e.g. `{ type: "members_updated" }`).
- New route: `GET /api/teams/[id]/stream` that **subscribes** to `teams:${teamId}` and forwards events to the client as SSE.
- Client: Team page opens an `EventSource` to that stream and on any message calls `fetchTeam()`.

**Pros:** Real time. Fits existing pattern (other streams in the app). No polling. Only runs when membership actually changes (low frequency).

**Cons:** New stream route and publish calls in member add/remove handlers.

---

### 4. Refetch when todos stream receives an event

**How:** When the existing daily-todos stream sends any event for this team, also call `fetchTeam()` once.

**Pros:** Reuses existing stream; no new endpoint.

**Cons:** New members with no tasks yet never trigger an event. Ties member list refresh to todo traffic. Less clear semantics.

---

### 5. BroadcastChannel (cross-tab only)

**How:** When a member is added/removed (e.g. in Team Details on the teams list page), post a message to a `BroadcastChannel`; the team page (if open in another tab) listens and calls `fetchTeam()`.

**Pros:** No backend change. Instant for same-browser tabs.

**Cons:** Only works when both “teams list” and “team detail” are open in the same browser. Does not help when the change is made from another device or by another user.

---

## Recommended Approach

Use **two mechanisms together**:

1. **Visibility refetch** – When the user returns to the tab, refetch team. Handles “I made a change elsewhere and came back” with no backend work.
2. **Team updates SSE** – Publish on member add/remove and subscribe on the team page so member cards update in real time for everyone viewing that team.

**Why this is best:**

- Membership changes are **infrequent**, so one extra stream per open team page is cheap.
- You get **real-time** card add/remove when anyone adds/removes a member, and **visibility refetch** as a fallback (e.g. if SSE reconnects or the user missed an event).
- Aligns with how daily-todos and other real-time features already work (Redis pub/sub + SSE).

**What about task assignment?**  
Task assignments already update in real time via the existing **daily-todos stream**. No extra refresh is needed for tasks; only the **member list** (who has a card) needs the above.

---

## Implementation Summary

- **Team page (`/teams/[id]/page.tsx`):**
  - On `document.visibilitychange` → if visible, call `fetchTeam()`.
  - Open `EventSource` to `GET /api/teams/[id]/stream`; on message, call `fetchTeam()`.

- **Backend:**
  - `POST /api/teams/[id]/members` and `DELETE /api/teams/[id]/members/[memberId]`: after success, `publish("teams:" + teamId, { type: "members_updated" })`.
  - New route: `GET /api/teams/[id]/stream` – subscribe to `teams:${teamId}`, send SSE events to the client.

- **Result:**
  - New or removed members get their card shown or removed in real time (and after returning to the tab via visibility refetch).
