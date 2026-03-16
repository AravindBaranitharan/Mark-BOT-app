# Sidebar Architecture: How It Works, Smooth Collapse, and Fixed Icons

This document explains how the app sidebar is built, how it smoothly collapses and expands, and how the icons stay fixed while the sidebar width and label text animate.

---

## 1. Component hierarchy and data flow

### 1.1 Component tree

```
ConditionalLayoutWrapper (wraps app when user is authenticated)
└── SidebarStateProvider          ← Persists open/collapsed to localStorage
    └── DashboardLayout
        └── SidebarProvider       ← Controlled: open={sidebarOpen} onOpenChange={setSidebarOpen}
            ├── AppSidebar        ← <Sidebar collapsible="icon"> + nav content
            │   └── Sidebar (ui/sidebar.tsx)  ← Renders gap + fixed container, sets data-state
            │       ├── sidebar-gap          ← In-flow spacer (reserves layout space)
            │       └── sidebar-container     ← fixed, holds actual sidebar UI
            │           └── sidebar-inner
            │               ├── SidebarHeader
            │               ├── SidebarContent (nav with links)
            │               └── SidebarFooter (SidebarTrigger)
            └── SidebarInset                  ← Main content area (flex-1)
```

### 1.2 Who owns “open” vs “collapsed”

- **SidebarStateContext** (`src/contexts/sidebar-state-context.tsx`): Holds `sidebarOpen` (boolean) and `setSidebarOpen`. Persists to **localStorage** (`sidebar-open`) so the choice survives reloads and navigations.
- **DashboardLayout** (`src/components/layout/dashboard-layout.tsx`): Reads `useSidebarState()` and passes `open={sidebarOpen}` and `onOpenChange={setSidebarOpen}` into **SidebarProvider**.
- **SidebarProvider** (`src/components/ui/sidebar.tsx`): Can be controlled (when `open` / `onOpenChange` are passed) or uncontrolled. It:
  - Derives **`state`** = `open ? "expanded" : "collapsed"`.
  - Sets **`data-state={state}`** on the wrapper div so CSS can target `[data-state="expanded"]` and `[data-state="collapsed"]`.
  - Sets **`data-collapsible="icon"`** when collapsed (because `<Sidebar collapsible="icon">`).
  - Writes a **cookie** (`sidebar_state`) when state changes so server or other tooling can know the preference.

So: **one source of truth** is `SidebarStateContext`; **SidebarProvider** is the controlled consumer that drives `data-state` and layout.

### 1.3 Mobile vs desktop

- **Mobile** (`useIsMobile()`): Sidebar is rendered as a **Sheet** (drawer). No width animation; open/close is the sheet’s open state (`openMobile`).
- **Desktop**: Sidebar is a **fixed** panel plus an in-flow **gap** div. Collapse/expand is **icon** mode: width animates between full width and icon-only width. The rest of this doc focuses on **desktop**.

---

## 2. Layout pattern: gap + fixed container

On desktop the sidebar does **not** push content by being in the flow. Instead:

1. **sidebar-gap** (`data-slot="sidebar-gap"`): A **in-flow** div that reserves horizontal space. Its **width** is what the main content sees (flex layout). It transitions between:
   - **Expanded:** `var(--sidebar-width)` (16rem)
   - **Collapsed:** `var(--sidebar-width-icon)` (62px in code, often overridden to 4rem in CSS)
2. **sidebar-container** (`data-slot="sidebar-container"`): **`position: fixed`**, same top/height as the viewport below the header. Its **width** is animated in sync with the gap.

So the “smooth” effect is: **both** the gap and the fixed container animate their **width** over 0.5s. The main content (SidebarInset) is next to the gap in the flex layout, so it moves smoothly as the gap width changes. The fixed sidebar overlaps that space and shrinks/grows in sync.

**Important:** The gap is never hidden. Hiding it would cause an instant reflow; keeping it and only changing its width avoids layout snap.

---

## 3. CSS variables

Defined on the sidebar wrapper (and in globals) and used for widths and transitions:

| Variable               | Value (typical)                 | Purpose                                    |
| ---------------------- | ------------------------------- | ------------------------------------------ |
| `--sidebar-width`      | 16rem                           | Expanded sidebar width                     |
| `--sidebar-width-icon` | 62px (TS) / 4rem (CSS fallback) | Collapsed “rail” width (icon-only)         |
| `--app-header-height`  | e.g. 4rem                       | Offsets the fixed sidebar below the header |

The fixed container and gap both use these so one place controls the two widths.

---

## 4. How the smooth collapse/expand works (timing)

All smooth behavior is done in **CSS** in `src/app/globals.css` (no JS animation). Two phases are coordinated with **delays**.

### 4.1 Collapsing (expanded → collapsed)

1. **Width** (sidebar-container + sidebar-gap + nav + links): **No delay**. Transition starts immediately: `transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s`. So for 0.5s the sidebar and gap shrink from 16rem to icon width.
2. **Text and section titles**: **0.5s delay**. They use `transition: opacity 0.2s ease-in 0.5s`, so they start fading out only after the width has finished shrinking. That avoids text being squashed or clipped during the width animation.

Result: width shrinks first, then labels fade out.

### 4.2 Expanding (collapsed → expanded)

1. **Text and section titles**: **No delay**. `transition: opacity 0.2s ease-in 0s` — they fade in first (over 0.2s).
2. **Width** (sidebar-container, gap, nav, links): **0.2s delay**. `transition: width 0.5s ... 0.2s` — width starts growing after the text has appeared, so the sidebar grows “into” the already-visible labels.

Result: text fades in first, then width expands.

### 4.3 Easing and duration

- **Width:** `0.5s cubic-bezier(0.4, 0, 0.2, 1)` (ease-out feel).
- **Opacity:** `0.2s ease-in` for labels and link text.

The same duration/delay pattern is applied to:

- `[data-slot="sidebar-container"]`
- `[data-slot="sidebar-gap"]`
- `[data-slot="sidebar-content"] nav`
- `[data-slot="sidebar-content"] nav a`
- Link text: `nav a > span:last-child`
- Section titles: `nav h3`

so everything stays in sync.

### 4.4 Mount guard (no flash on load)

DashboardLayout sets `data-mounting={!isMounted ? "true" : undefined}` on **SidebarProvider** (and `isMounted` becomes true after a short delay). In CSS:

- When `[data-mounting="true"]`, all transitions on the sidebar container, gap, content, links, and titles are **disabled** (`transition: none`).
- Widths are forced to **expanded** (16rem).

So on first paint the sidebar always appears expanded with no intermediate animation, avoiding a flash of collapsed or half-animated state.

---

## 5. How the icons stay fixed (don’t move during collapse/expand)

Icons stay in the same place because they are **taken out of flow** and given **fixed coordinates**, while only the **width** and **opacity** of other elements are animated.

### 5.1 Structure of each nav link (AppSidebar)

In `src/components/layout/app-sidebar.tsx`, each item is a single `<Link>` containing two spans:

```tsx
<Link href={...} className="...">
  {/* Icon - fixed position at left padding */}
  <span className="absolute ... w-5 h-5">   {/* first-child */}
    <item.icon className="h-5 w-5 ..." />
  </span>
  {/* Text - after icon, fades in/out */}
  <span className={state === "collapsed" ? "opacity-0 ..." : "opacity-100 ml-8"}>
    {item.name}
  </span>
</Link>
```

- **First span:** icon wrapper.
- **Second span:** label text.

The **link** has `position: relative`, so the absolute span is positioned relative to the link. The link’s width and padding are what animate; the icon span’s position does not.

### 5.2 CSS that keeps the icon fixed (globals.css)

- **Icon wrapper** (`nav a > span:first-child`):
  - `position: absolute !important`
  - `left: 0.75rem !important` — always 12px from the left edge of the link (same as link’s padding-left).
  - `top: 50%` + `transform: translateY(-50%)` — vertically centered in the link.
  - Fixed size: `width: 20px`, `height: 20px`.
  - **`transition: none !important`** — the icon wrapper never animates; it stays at the same position and size.

So when the sidebar (and thus the link) shrinks or grows, the **left edge** of the link moves with the sidebar, but the icon stays at **12px from that left edge**. From the user’s point of view, the icon stays in a fixed place (same distance from the sidebar’s left edge); only the width of the sidebar and the visibility of the text change.

- **Text span** (`nav a > span:last-child`):
  - Has `margin-left: 2rem` (32px = 12px padding + 20px icon) so it sits to the right of the icon when expanded.
  - Only **opacity** is transitioned (with the 0s / 0.5s delays described above). No position or width animation on the text span itself.

### 5.3 Why this doesn’t jump

- The **sidebar container** and **gap** animate **width** only.
- **Nav and links** use `width: 100%` and consistent padding; their width comes from the sidebar content area, so they shrink/grow with it.
- The **icon** is absolutely positioned with a fixed `left` and **no transition**; it doesn’t move during the width animation.
- The **text** only fades in/out; its position (margin-left) is constant, so no horizontal movement.

Net effect: the icon stays visually fixed relative to the sidebar’s left edge; the rest of the row (width and text opacity) animates around it.

---

## 6. Toggle and persistence

- **SidebarTrigger** (hamburger in the footer) and optional **SidebarRail** (edge hit area) call `toggleSidebar()` from `useSidebar()`, which flips `open` (desktop) or `openMobile` (mobile).
- **SidebarProvider**’s `setOpen` (used when controlled) updates internal state and calls `onOpenChange`, so **DashboardLayout**’s `setSidebarOpen` runs and **SidebarStateContext** updates.
- **SidebarStateContext** persists to **localStorage** in a `useEffect` when `sidebarOpen` changes.
- **SidebarProvider** also writes the **cookie** when state changes.

So: toggle → context updates → SidebarProvider gets new `open` → `data-state` and `data-collapsible` update → CSS applies the transitioned widths and opacities. Icons stay fixed because their position and transition are explicit in CSS.

---

## 7. File reference

| File                                                   | Role                                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `src/contexts/sidebar-state-context.tsx`               | Holds open/collapsed, persists to localStorage                                                               |
| `src/components/layout/conditional-layout-wrapper.tsx` | Wraps app with SidebarStateProvider                                                                          |
| `src/components/layout/dashboard-layout.tsx`           | Uses useSidebarState, passes open/onOpenChange to SidebarProvider, sets data-mounting                        |
| `src/components/ui/sidebar.tsx`                        | SidebarProvider, Sidebar (gap + fixed container), SidebarTrigger, useSidebar, data-state / data-collapsible  |
| `src/components/layout/app-sidebar.tsx`                | Nav content: Sidebar with collapsible="icon", link structure (icon span + text span), uses state for opacity |
| `src/app/globals.css`                                  | All sidebar widths, transitions, delays, icon positioning (absolute, transition: none), mount guard          |

---

## 8. Summary

- **State:** SidebarStateContext (localStorage) → DashboardLayout → SidebarProvider → `data-state` / `data-collapsible`.
- **Smooth collapse/expand:** CSS only. Width of gap + fixed container + nav + links animates (0.5s); text/titles use opacity with a delay so collapse = width first then fade out, expand = fade in then width.
- **Icons fixed:** Icon is in an absolutely positioned span with fixed `left: 0.75rem` and `transition: none`; the link and sidebar animate width and the text fades. Icon position never transitions, so it stays visually fixed as the sidebar opens and closes.
