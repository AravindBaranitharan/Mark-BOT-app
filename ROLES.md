# Roles and work queues

How the business roles in the ERP SRD map onto the roles the app already has, and which work each one can see and act on. Read this before adding a role, a queue or a permission.

## The two layers

1. **Access role** (`UserRole`, unchanged). This is what the RBAC matrix in `src/lib/rbac/config.ts` and `middleware.ts` uses. It decides routes and actions. No role was added for the SRD.
2. **Work function** (new, derived). The job a person does inside a team, read from their team title (`TeamMembership.title`) only; the free-text staff position is not used. Code lives in `src/lib/work-roles/`.

A work function never grants a route or an action that the access role does not already allow. It only decides which queue a person sees and which step they may act on. Every check is also limited to the teams the person belongs to.

## Business role to app role

| Business role (SRD) | Access role | Team access | Team title (`TeamMembership.title`) | Work function |
|---|---|---|---|---|
| Director / owner | `DIRECTOR` | n/a | n/a | none (acts in every queue by role) |
| Project Manager (Prasanna, Meha) | `PROJECT_MANAGER` | n/a | n/a | none (acts in every queue by role) |
| Sales person | `TEAM_MEMBER` | member | Sales Executive | `sales` |
| Sales lead | `TEAM_MANAGER` | manager | Sales Executive | `sales` |
| Script writer | `TEAM_MEMBER` | member | Scriptwriter, Content Writer | `script_writer` |
| Content Head (Dravid) | `TEAM_MANAGER` | manager | Content Head | `content_head` |
| Video editor (Abhishek, Stephan) | `TEAM_MEMBER` | member | Video Editor | `video_editor` |
| Editing Head (Tharukesh) | `TEAM_MANAGER` | manager | Video Editing Head | `editing_head` |
| Videographer | `TEAM_MEMBER` | member | Videographer, Photographer | `videographer` |
| Social media manager (Jeniffer) | `TEAM_MEMBER` | member | Social Media Manager | `social_media_manager` |
| Designer | `TEAM_MEMBER` | member | Graphic Designer | `designer` |
| Accountant | `ACCOUNTANT` | n/a | n/a | none |
| Client | `CLIENT` | n/a | n/a | none (client portal is unchanged) |

The mapping table in code is `WORK_FUNCTION_DEFINITIONS` in `src/lib/work-roles/constants.ts`. The "Access role" and "Team access" columns are what each function normally holds; the code does not require them. The title match is on whole words (a "Video Editing Head" is an Editing Head, not also a Video Editor).

### Who can hand out the privileged titles

Sales, Content Head and Video Editing Head carry authority beyond a team (sales can onboard clients, the heads sign off QC), so only Directors and Project Managers (`MANAGE_TEAM_MEMBERS`) can give, change or remove them. A Team Manager gets 403 when adding a member with one of these titles or editing a membership that has or would get one, including their own. Other titles (Scriptwriter, Video Editor, ...) stay editable by Team Managers for their own team. The Sales job also only counts for the Team Member and Team Manager access roles.

### Setting a person up

1. Give them the access role from the table (Staff page).
2. Add them to the right team and set the team role (member or manager).
3. Set their **team role** (the title) from the dropdown when adding them to the team. Three presets were added for this: Sales Executive, Content Head, Video Editing Head. A custom title still works if it contains one of the aliases in `constants.ts`.

Someone with no matching title simply has no work function, so they see no queues.

## What each role can do

| Work | Who | Where |
|---|---|---|
| Create and work leads, fill the case sheet, onboard a client from a lead | `sales` (own leads), Director, Project Manager (all leads) | `/leads` |
| Claim an unassigned script topic and write it | `script_writer` on the client's team | My Work, then the topic flow |
| Assign a script writer to a topic, approve scripts | Director, Project Manager, the client's team manager | client page topics (unchanged) |
| Approve a reel in internal QC | one `editing_head` and one `content_head` on the client's team (both must approve) | quality check button on each reel in the topic flow |
| Record what a client said (shared on, by which channel, response, notes) | any staff member with access to that client | "Client feedback" button on a topic |
| Read the edit history of a topic and its script | any staff member with access to that client | "History" button on a topic |
| Mark a client onboarded without a team and assign the team | Director, Project Manager | client page (unchanged) |

A lead belongs to its owner: once management reassigns it, the original creator loses access (an ownerless lead stays with its creator). A sales person converting a lead gets a 409 if a client with the same name or email already exists, because they cannot see the client list.

Most sales calls happen outside the app, so the lead flow is deliberately light: a stage, notes, and the case sheet (whose call-details section is where call outcomes are logged afterwards).

## Rules the code follows

- **Management roles are not functions.** Directors and Project Managers can step into any queue through their access role. They do not need a title.
- **Team scoping.** A function counts only on the team being worked on. A script writer on team A cannot claim topics of a client on team B, and a client with no team has no queue.
- **Queues are claim-based.** Claiming is one conditional database update, so two people cannot take the same item. The first wins and the other gets a clear "already taken" message. Managers assign through the existing edit route instead of claiming.
- **Both QC heads.** The newest decision per head counts; any "changes requested" blocks, and the reel passes only when both newest decisions are approvals given by two different people. Replacing the reel's video file starts QC over (earlier approvals no longer count, though they stay in the history). Directors and Project Managers can record a head's decision only when nobody on the client's team holds that title. The gate on moving a reel to completed/posted/delivered applies only to reels created from a monthly topic (`clientTopicId`); older reels behave as before.
- **History is best effort.** Revisions and feedback are written after the save, never inside it, so a failure there cannot lose a script edit.
- **Client portal untouched.** Clients do not use the platform. Their answers are recorded by staff as feedback records; the portal's own approval fields are never written.

## Known limits

- Marking a posting record as posted can still set a topic-driven reel to `posted` without QC. It was left open on purpose so a real post can always be recorded.
- A Team Manager can still change anyone's staff position, but positions no longer grant any work function.
- Titles are free text. A custom title that matches no alias gives no work function. Add the alias in `src/lib/work-roles/constants.ts` rather than special-casing a name.
- Not built yet: delay attribution (internal vs client), a per-client stage dashboard for Project Managers, strategy-meeting notes, and moving the topic/script status names to the SRD wording.

## Adding a role or queue

1. Prefer a new work function over a new `UserRole`. Add it to `WORK_FUNCTIONS` and `WORK_FUNCTION_DEFINITIONS` with its aliases.
2. Gate the API with `getWorkFunctions` / `canActAs` from `src/lib/work-roles/server.ts`, always passing the client's `teamId`.
3. Do not edit `ROUTE_PERMISSIONS` or `ACTION_PERMISSIONS` unless the route itself must open up; if you must, the API still has to check the function.
4. New tables with an `organizationId` go in `TENANT_SCOPED_MODELS` (`src/lib/db/tenant-extension.ts`) and need a migration folder.
