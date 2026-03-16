# Microsoft Clarity Setup

This app uses [Microsoft Clarity](https://clarity.microsoft.com/) for session recordings, heatmaps, and behavioral analytics. Clarity is integrated via the `@microsoft/clarity` npm package and initializes only when a project ID is configured.

## Setup

1. **Create a Clarity project**
   - Go to [clarity.microsoft.com/projects](https://clarity.microsoft.com/projects)
   - Sign in with a Microsoft account and create a new project for this site

2. **Get your project ID**
   - Open the project → **Settings** → **Overview**
   - Copy the **Project ID** (e.g. `abc123xyz`)

3. **Configure the app**
   - Add to `.env.local` (or your deployment env):
   ```bash
   NEXT_PUBLIC_CLARITY_PROJECT_ID=your_project_id_here
   ```

   - Rebuild/restart so the env var is picked up (`NEXT_PUBLIC_*` is inlined at build time)

If `NEXT_PUBLIC_CLARITY_PROJECT_ID` is not set, Clarity is not loaded and the app runs as before.

## Implementation

- **Package**: `@microsoft/clarity`
- **Component**: `src/components/clarity-provider.tsx` – client component that calls `Clarity.init(projectId)` in `useEffect`
- **Layout**: `src/app/layout.tsx` – renders `<ClarityProvider />` so Clarity runs on all pages

## Optional: Identify, tags, events

You can use Clarity’s APIs elsewhere in the app (e.g. after the user is known):

- **Identify** (hashed custom ID / session / page): `Clarity.identify(customId, customSessionId?, customPageId?, friendlyName?)`
- **Tags**: `Clarity.setTag("key", "value")`
- **Events**: `Clarity.event("event-name")`
- **Cookie consent** (if required): `Clarity.consent()` or `Clarity.consentV2({ ad_Storage, analytics_Storage })`
- **Upgrade session** (prioritize recording): `Clarity.upgrade("reason")`

Import: `import Clarity from "@microsoft/clarity";` (use in client components or after `typeof window !== "undefined"`).

## Links

- [Clarity dashboard](https://clarity.microsoft.com/)
- [Clarity API docs](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-api)
- [npm package](https://www.npmjs.com/package/@microsoft/clarity)
