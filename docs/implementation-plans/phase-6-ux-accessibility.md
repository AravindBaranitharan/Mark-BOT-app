# Phase 6: UX & Accessibility

**Goal:** Consistent loading and empty states; better accessibility on main flows.

**Depends on:** None. Can run in parallel with other phases.

**Related:** [IMPROVEMENT_ROADMAP.md §6](../IMPROVEMENT_ROADMAP.md)

---

## 6.1 Loading and empty states

- [ ] **Audit key pages**
  - Dashboard, Teams (list and team detail), Attendance, Clients (list and detail). For each:
    - Is there a clear loading state (skeleton or spinner) while data is loading?
    - Is there a clear empty state when there is no data (e.g. “No tasks this week”, “No clients”, “No attendance records”)?

- [ ] **Add or standardize**
  - Where loading is missing, add a simple skeleton or spinner.
  - Where empty state is missing or vague, add a short message and optional CTA (e.g. “Create your first client”).

**Acceptance:** Dashboard, teams, attendance, and clients have visible loading and explicit empty states.

---

## 6.2 Accessibility

- [ ] **Run audits**
  - Use Lighthouse (Chrome DevTools) or axe DevTools on: login, dashboard, one team page, attendance. Note critical and serious issues (focus order, missing labels, contrast).
  - For **axe DevTools** reports (e.g. shared test links), use the [axe remediation plan](./axe-remediation-plan.md) to map rule IDs to fixes and code locations.

- [ ] **Fix critical issues**
  - Focus: ensure tab order is logical; focus isn’t trapped in modals without a way back.
  - Labels: form inputs have `<label>` or `aria-label`; buttons have accessible names.
  - Contrast: text and interactive elements meet minimum contrast (WCAG AA where feasible).

- [ ] **Semantic HTML and ARIA**
  - Use `<button>` for actions, `<nav>` for navigation; add `aria-*` where the component doesn’t map 1:1 to a native element (e.g. custom dropdown).

**Acceptance:** No critical a11y failures on the audited pages; focus and labels are correct on main flows.

---

## Phase 6 completion checklist

- [ ] Loading and empty states documented or added for dashboard, teams, attendance, clients.
- [ ] Lighthouse/axe run and critical issues fixed for at least login and dashboard.
