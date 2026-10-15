# Test guide: roles, work queues and the SRD features

Manual checks for everything added on the `work-roles` branch (plus the two features that went out just before it). Work through the sections in order: the setup creates the people the later sections use. Role background is in `ROLES.md`.

## 0. Before you start

- Run the app: `npm run dev -- -p 3001` (port 3000 may be taken). Set `NEXTAUTH_URL` to the same port if sign-in redirects wrongly.
- The database must have these migrations applied: `20261015140000_posting_counter_shoot_prompt`, `20261015150000_client_case_sheet`, `20261016090000_work_queues_leads_qc_feedback`. Check with `npx prisma migrate status`.
- Use a test organization or test clients. The database may be shared, so do not run these on real client data.
- Automated checks (no server or database needed):
  - `npx tsc --noEmit` and `npm run lint`
  - Pure-logic specs: `npx playwright test tests/api/script-queue.api.spec.ts tests/api/leads.api.spec.ts tests/api/reel-qc.api.spec.ts tests/api/topic-revisions.api.spec.ts tests/api/client-feedback.api.spec.ts tests/api/case-sheet.api.spec.ts`. The repo config starts a dev server; use a throwaway config with no `webServer` if you only want these.

## 1. Test people

Create these users on the Staff page (or reuse existing ones), then add each to a team and set the **team role** in the Add Member dialog:

| Login | Access role | Team | Team access | Team role (title) |
|---|---|---|---|---|
| `pm` | Project Manager | n/a | n/a | n/a |
| `sales1`, `sales2` | Team Member | Sales team | member | Sales Executive |
| `writer1`, `writer2` | Team Member | Content team A | member | Scriptwriter |
| `chead` | Team Manager | Content team A | manager | Content Head |
| `ehead` | Team Manager | Content team A | manager | Video Editing Head |
| `editor1` | Team Member | Content team A | member | Video Editor |
| `other` | Team Member | Content team B | member | Scriptwriter |

Also create one test client assigned to Content team A (the "team A client") and one assigned to Content team B (the "team B client").

**Check:** open `GET /api/work-roles/me` while signed in as each user. Expected `functions`:
`sales1` is `["sales"]`, `writer1` is `["script_writer"]`, `chead` is `["content_head"]`, `ehead` is `["editing_head"]`, `editor1` is `["video_editor"]`, `pm` is `[]` with `isManagement: true`.

## 1b. Who can hand out privileged titles

1. As `pm`: add a member to a team with the title Sales Executive, Content Head or Video Editing Head. Works.
2. As a Team Manager (`chead`): try to add a member with the title Sales Executive, then try to change your own title to Sales Executive. Both return 403 ("Only Directors and Project Managers..."). Changing a member to Scriptwriter or Video Editor still works.
3. As `chead`: try to remove or change a member's existing Content Head / Sales title. Also 403.
4. Set a staff position of "Sales" on an Accountant or on any user without a sales team title: they still get no Leads link and `GET /api/leads` returns 403.

## 2. Sidebar and route access

| Sign in as | Expect |
|---|---|
| `pm` | Leads link visible |
| `sales1` | Leads link visible |
| `writer1`, `chead`, `editor1` | No Leads link |
| `writer1` opens `/leads` by URL | Page loads but shows "You don't have access to leads" |
| `writer1` calls `GET /api/leads` | 403 |
| signed out, `GET /api/leads` | 401 |

Existing menus must be unchanged for every role (compare with another branch if unsure).

## 3. Leads (sales)

1. As `sales1`: **New lead** with a name only. It appears under the New tab, owner is `sales1`.
2. Edit contact details and notes. Move it through In discussion and Proposal sent.
3. Open the lead and fill part of the **case sheet**. The "x of y answered" badge goes up; the "why switching" question appears only when the earlier answer calls for it.
4. As `sales2`: the list must not show `sales1`'s lead; opening it by URL must fail. After `pm` reassigns a lead from `sales1` to `sales2`, `sales1` can no longer open it.
5. As `pm`: sees every lead; can reassign the owner through the API (`PATCH /api/leads/{id}` with `ownerId`); the new owner must be a sales user, otherwise 400/403.
6. Move a lead to **Won** as `sales1`: every Project Manager gets one notification "Onboard {lead}". Move it again or reload: no second notification.
7. **Convert to client** as `sales1` (fill project type and onboarding date):
   - A client is created with **no team**. `sales1` cannot choose a team (sending `teamId` returns 403).
   - Every Project Manager gets "Assign a team to {client}", linking to the client page.
   - If a client with the same name or email already exists, a sales user gets 409 (a Director/PM is not blocked).
   - The lead is locked (stage change returns 409) and a second convert returns 409.
   - Case sheet answers now show on the client page card and edits from the lead page change the client's sheet.
8. As `pm`, open the new client, assign a team, and confirm normal client features work.
9. As `pm`, delete a test lead (only management can). `sales1` deleting returns 403.

## 4. Script queue

1. As `pm`, add monthly topics to the team A client, with no script writer assigned.
2. As `writer1`: My Work shows an **Open script topics** section with the unassigned topics and a **Claim** button.
3. As `other` (team B): the same topics must NOT appear, and calling the claim endpoint directly returns 403/404.
4. As `editor1` and `chead`: no Open script topics section (editors are not writers; team managers assign instead). Claim API returns 403.
5. `writer1` and `writer2` both press Claim on the same topic at the same time (two browsers): one succeeds, the other sees "Someone else has already taken this topic" and the row disappears.
6. After claiming, the topic moves to `writer1`'s own list. `writer1` can write the script and set it In review.
7. `writer1` releases the topic while it is draft or in review: it returns to the queue. Once a manager approves the script, release returns 409.
8. A rejected topic or a closed client never appears in the queue.
9. Existing behaviour: `pm` assigning a writer from the topic row still works and the assigned writer still sees it under their own work.

## 5. Topic history and client feedback

1. Open a topic (`/clients/{id}/topics/{topicId}`). Edit the script twice, then click **History**: Script tab lists the versions newest first, with who and when, and a line diff against the previous one. The first edit also shows the original as version 1.
2. Change only the script status: no new version. Change the topic name: a Topic details version appears.
3. Click **Client feedback**:
   - Log "shared with client" (when, channel).
   - Then record what the client said: Approved, or Changes requested (notes are required for changes), or No response.
   - Entries show in a timeline with who recorded them.
4. Confirm the client portal and the Script/Reel approval fields are unchanged by this.
5. A user without access to the client (team B `other` on the team A client) gets 404 from both APIs.

## 6. Dual QC on reels

1. On a team A topic, go to the **Reels** step and upload a test video (this also exercises the existing upload).
2. Click the shield button on the reel: panel shows "Pending" with both heads empty.
3. As `ehead`: **Approve**. Status stays Pending (waiting for the Content Head).
4. As `chead`: **Request changes** without a note is rejected; with a note it is saved and status becomes Changes requested.
5. As `chead`: **Approve** again. The newest decision per head counts, so status is now Passed; earlier decisions stay in the history.
   - One person cannot pass alone: with `ehead` approved, if `ehead` also tries to approve as Content Head (needs a user holding both titles, set by `pm`) the API returns 409.
   - Replace the reel's video file: status goes back to Awaiting QC and both heads must approve again. The old decisions stay in the history list.
6. As `editor1`, `writer1`, and `pm` (while a head exists on the team): no Approve buttons, and the API returns 403 if called directly.
7. Remove the Content Head title from `chead` (or use a team with no head): `pm` may now record that head's decision.
8. Gate: for a reel made from a monthly topic, try to set its video status to completed, posted or delivered (through the reel update used by the content pipeline) before QC passes. Expected 409 with `QC_REQUIRED`. After QC passes it succeeds. Moves to `in_qc` or `stashed` are never blocked.
9. A reel that was not created from a monthly topic is never blocked, whatever its QC state. Creating a topic-based reel already marked completed/posted/delivered returns 409.
10. Known gap: marking a posting record as posted still sets the reel to `posted` without QC.

## 7. Earlier features released with this (quick checks)

- **Sales case sheet on the client page** (Director/PM): card shows the answered count; Edit opens the form; unsaved-changes prompt appears when closing with edits; invalid email or link shows an error; a team member of the client can read but not edit.
- **6 videos live prompt:** on a test client, mark posting records `posted` one by one in the same batch month. When the 6th goes live, each active Project Manager gets one notification "Ask {client} for shoot availability" linking to the client page. Marking a 7th or re-saving does not send another. A different batch month starts a new count.
- **Monthly topics, topic flow, My Work, board topic tags** and **salary loss of pay**: use the checks in the commit messages of `7b416cb` and `458de0f`.

## 8. Regression checks (nothing existing should change)

- Sign in as each of Director, Project Manager, Team Manager, Team Member, Accountant: the menu and reachable pages are the same as before, except Leads for sales/management.
- Client creation from the Clients page is still Director/Project Manager only.
- Team Manager/Member still cannot open `/clients` or `/staff`.
- Existing reels, scripts and shoots work as before; creating or editing a reel that is not from a topic is never blocked by QC.
- The client portal pages still load for a client login.

## 9. Cleanup

Delete the test leads, clients, topics, reels and users, or discard the test organization. Test notifications can be marked read.
