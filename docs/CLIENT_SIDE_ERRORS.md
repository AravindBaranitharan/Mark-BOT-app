# Client-Side Exception Causes & Fixes

This doc lists **potential causes** of "Application error: a client-side exception has occurred" in the Next.js app and what was done (or what to check) for each.

---

## 1. Hydration mismatch (fixed)

**Cause:** Server and client render different HTML because state is derived from browser-only APIs during initial render.

**Fixed:**

- **DashboardLayout** (`src/components/layout/dashboard-layout.tsx`): Sidebar state was initialized from `localStorage` in `useState(() => { ... localStorage.getItem(...) })`. On the server `window` is undefined so it always returned `true`; on the client it could return `false` → mismatch. **Fix:** Initialize with constant `true`, then restore from `localStorage` in a `useEffect` after mount.
- **useIsMobile** (`src/hooks/use-mobile.ts`): Initial state was `undefined` (then `!!undefined` = false). Switched to explicit `useState(false)` so server and client first render match; real value is set in `useEffect`.

---

## 2. Unsafe `session` access (hardened)

**Cause:** Using `session.user.id` (or similar) when `session` or `session.user` can be null/undefined (e.g. during loading or token refresh).

**Hardened:**

- **Dashboard page:** Attendance section now uses `session?.user?.id ?? ""` for `userId` props so a brief null session doesn’t throw.
- **AppSidebar:** `fetchPreferences` and team filter only use `session.user.id` after checking `session?.user?.id` (or equivalent).

**Still safe:** UserMenu returns early with `if (!session?.user)` before any `session.user` access.

---

## 3. Other potential causes (to watch)

- **Invalid dates:** `format(date, "yyyy-MM-dd")` (e.g. from `date-fns`) throws if `date` is invalid. Ensure API/state dates are valid or guard with `isValid(date)` before formatting.
- **Non-array `.map()`:** If the API returns an object instead of an array, `.map()` throws. Use `Array.isArray(data) ? data.map(...) : []` or `(data ?? []).map(...)` when the shape is uncertain.
- **Context used outside provider:** `useTeams()` and `useSidebar()` throw if used outside their providers. Only use them inside the layout tree that provides the context.
- **`JSON.parse` in render:** Parsing in render (or in state initializer) can throw on malformed data. Prefer parsing in `useEffect` or event handlers, or wrap in try/catch.

---

## 4. Debugging

- **Browser console (F12 → Console):** The real error and stack trace appear there; use them to find the exact component and line.
- **React DevTools:** Check which component is rendering when the error occurs.
- **Error boundary:** Adding an error boundary around the main content can show a fallback UI and log the error instead of the generic "Application error" page.

---

## 5. Summary

The main fix was **DashboardLayout sidebar state** (localStorage during initial state → hydration mismatch). **useIsMobile** was made hydration-safe, and **session** access was hardened in the dashboard and sidebar. If errors persist, use the console stack trace and the list above to narrow down the cause.
