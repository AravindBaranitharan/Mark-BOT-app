# Sidebar Collapse CSS Guide (Portable)

CSS-only guide to recreate the **smooth collapse/expand** and **fixed icons** sidebar behavior in any project. No framework or backend—just the styling rules and the structure they expect.

---

## 1. Required HTML structure

### 1.1 Wrapper (must have)

- A **wrapper** that has **`data-state="expanded"`** or **`data-state="collapsed"`** (you toggle this with JS).
- When collapsed, the same wrapper (or sidebar root) should have **`data-collapsible="icon"`** so icon-only rules apply.
- Optional: **`data-mounting="true"`** on first paint, then remove after ~100ms to avoid flash (disable transitions and force expanded width until then).

### 1.2 Layout: gap + fixed panel

- **Gap div** (in flow): reserves space. Give it a `data-slot="sidebar-gap"` (or a class you target). Never hide it—only animate its **width**.
- **Sidebar panel**: `position: fixed`; same width as the gap. Give the **container** `data-slot="sidebar-container"` (or a class). The **inner** content area (nav, etc.) lives inside this.

### 1.3 Nav link structure (for fixed icons)

Each link must contain **two** children:

```html
<a href="..." style="position: relative;">
  <!-- 1) Icon wrapper - first child -->
  <span class="icon-wrapper">
    <svg>...</svg>
  </span>
  <!-- 2) Label - second child -->
  <span class="label">Dashboard</span>
</a>
```

- **First child:** icon wrapper (will be absolutely positioned).
- **Second child:** text label (only opacity is animated).

The **parent** of the links (e.g. `<nav>`) should be inside a content div you can target (e.g. `data-slot="sidebar-content"`).

---

## 2. CSS variables (set on wrapper or `:root`)

```css
:root {
  --sidebar-width: 16rem;
  --sidebar-width-icon: 4rem;
  --app-header-height: 4rem; /* if sidebar is below a fixed header */
}
```

Use `--sidebar-width` for expanded width and `--sidebar-width-icon` for collapsed (icon rail) width.

---

## 3. Timing and behavior (what the CSS does)

- **Collapsing:** Width (container + gap + nav + links) animates **immediately** (0.5s, no delay). Text and section titles fade out **after** width finishes (opacity 0.2s with **0.5s delay**).
- **Expanding:** Text and titles fade **in** first (0.2s, no delay). Width animates **after** (0.5s with **0.2s delay**).
- **Icon:** Never transitions. Absolutely positioned at a fixed `left`; only the link’s width and the text’s opacity change.

---

## 4. CSS (copy and adapt selectors to your project)

Replace `[data-slot="sidebar-..."]` with your own classes if you prefer (e.g. `.sidebar-gap`, `.sidebar-container`). Keep the same **logic**: target the gap, the fixed container, the content, nav, links, first span (icon), last span (text), and section titles. Toggle state via `[data-state="expanded"]` / `[data-state="collapsed"]` and `[data-collapsible="icon"]` on the wrapper.

### 4.1 Gap (in-flow spacer)

```css
[data-slot="sidebar-gap"] {
  display: block !important;
  width: var(--sidebar-width, 16rem) !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
  will-change: width !important;
}

[data-state="expanded"] [data-slot="sidebar-gap"] {
  width: var(--sidebar-width, 16rem) !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0.2s !important;
}

[data-state="collapsed"] [data-slot="sidebar-gap"],
[data-collapsible="icon"] [data-slot="sidebar-gap"] {
  width: var(--sidebar-width-icon, 4rem) !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
}
```

### 4.2 Fixed sidebar container

```css
[data-slot="sidebar-container"] {
  position: fixed; /* keep fixed */
  top: var(--app-header-height, 0) !important;
  height: calc(100vh - var(--app-header-height, 0)) !important;
  width: var(--sidebar-width, 16rem) !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
  transform-origin: left center !important;
  will-change: width !important;
}

[data-state="expanded"] [data-slot="sidebar-container"] {
  width: var(--sidebar-width, 16rem) !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0.2s !important;
}

[data-state="collapsed"] [data-slot="sidebar-container"],
[data-collapsible="icon"] [data-slot="sidebar-container"] {
  width: var(--sidebar-width-icon, 4rem) !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
}
```

### 4.3 Mount guard (no flash on load)

```css
[data-mounting="true"] [data-slot="sidebar-container"],
[data-mounting="true"] [data-slot="sidebar-gap"],
[data-mounting="true"] [data-slot="sidebar-content"] nav a,
[data-mounting="true"] [data-slot="sidebar-content"] nav a > span:last-child,
[data-mounting="true"] [data-slot="sidebar-content"] nav h3 {
  transition: none !important;
}

[data-mounting="true"] [data-slot="sidebar-container"],
[data-mounting="true"] [data-slot="sidebar-gap"] {
  width: var(--sidebar-width, 16rem) !important;
}
```

### 4.4 Sidebar content area

```css
[data-slot="sidebar-content"] {
  padding: 9px !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  box-sizing: border-box !important;
}

[data-collapsible="icon"] [data-slot="sidebar-content"] {
  align-items: flex-start !important;
  padding: 9px !important;
}
```

### 4.5 Nav (full width, shrinks with sidebar)

```css
[data-slot="sidebar-content"] nav {
  width: 100% !important;
  min-width: 0 !important;
  max-width: 100% !important;
  padding: 0 !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
}

[data-collapsible="icon"] [data-slot="sidebar-content"] nav {
  width: 100% !important;
  min-width: 0 !important;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
}
```

### 4.6 Section titles (fade in/out with delay)

```css
[data-slot="sidebar-content"] nav h3 {
  transition: opacity 0.2s ease-in !important;
  opacity: 1;
  min-height: 1.5rem !important;
  height: 1.5rem !important;
}

[data-state="expanded"] [data-slot="sidebar-content"] nav h3 {
  transition: opacity 0.2s ease-in 0s !important;
}

[data-state="collapsed"] [data-slot="sidebar-content"] nav h3,
[data-collapsible="icon"] [data-slot="sidebar-content"] nav h3 {
  opacity: 0 !important;
  transition: opacity 0.2s ease-in 0.5s !important;
  min-height: 1.5rem !important;
}
```

### 4.7 Links (width + padding animate; icon does not)

```css
[data-slot="sidebar-content"] nav a {
  height: 36px !important;
  min-height: 36px !important;
  max-height: 36px !important;
  width: 100% !important;
  min-width: 0 !important;
  max-width: 100% !important;
  padding-left: 0.75rem !important;
  padding-right: 0.75rem !important;
  margin: 0 !important;
  position: relative !important;
  overflow: hidden !important;
  display: flex !important;
  align-items: center !important;
  border-radius: 0.375rem !important;
  box-sizing: border-box !important;
  transition:
    width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s,
    max-width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s,
    padding-right 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
}

[data-collapsible="icon"] [data-slot="sidebar-content"] nav a,
[data-state="collapsed"] [data-slot="sidebar-content"] nav a {
  width: 100% !important;
  min-width: 0 !important;
  max-width: 100% !important;
  padding-left: 0.75rem !important;
  padding-right: 0.8125rem !important;
  border-radius: 0.375rem !important;
  transition:
    width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s,
    max-width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s,
    padding-right 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0s !important;
}

[data-state="expanded"] [data-slot="sidebar-content"] nav a {
  width: 100% !important;
  max-width: 100% !important;
  padding-left: 0.75rem !important;
  padding-right: 0.75rem !important;
  transition:
    width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0.2s,
    max-width 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0.2s,
    padding-right 0.5s cubic-bezier(0.4, 0, 0.2, 1) 0.2s !important;
}
```

### 4.8 Icon wrapper (fixed position – never moves)

```css
[data-slot="sidebar-content"] nav a > span:first-child {
  position: absolute !important;
  left: 0.75rem !important;
  top: 50% !important;
  transform: translateY(-50%) !important;
  margin: 0 !important;
  padding: 0 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
  width: 20px !important;
  height: 20px !important;
  z-index: 10 !important;
  transition: none !important;
  pointer-events: none !important;
  line-height: 1 !important;
  box-sizing: border-box !important;
}

[data-slot="sidebar-content"] nav a > span:first-child svg {
  pointer-events: auto !important;
}

[data-slot="sidebar-content"] nav a svg,
[data-slot="sidebar-content"] nav a > span svg {
  width: 20px !important;
  height: 20px !important;
  min-width: 20px !important;
  min-height: 20px !important;
  max-width: 20px !important;
  max-height: 20px !important;
  flex-shrink: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  display: block !important;
  color: inherit !important;
  transition: none !important;
  vertical-align: middle !important;
  line-height: 1 !important;
}
```

### 4.9 Text label (opacity only; position fixed with margin-left)

```css
[data-slot="sidebar-content"] nav a > span:last-child {
  margin-left: 2rem !important;
  opacity: 1;
}

[data-state="expanded"] [data-slot="sidebar-content"] nav a > span:last-child {
  transition: opacity 0.2s ease-in 0s !important;
  opacity: 1 !important;
}

[data-state="collapsed"] [data-slot="sidebar-content"] nav a > span:last-child,
[data-collapsible="icon"]
  [data-slot="sidebar-content"]
  nav
  a
  > span:last-child {
  opacity: 0 !important;
  transition: opacity 0.2s ease-in 0.5s !important;
}
```

---

## 5. Summary checklist for another project

1. **HTML:** Wrapper with `data-state="expanded"|"collapsed"` and (when collapsed) `data-collapsible="icon"`. Optional `data-mounting="true"` on first paint.
2. **Layout:** In-flow **gap** div + **fixed** sidebar container; both use `--sidebar-width` and `--sidebar-width-icon`.
3. **Links:** Each link is `position: relative` with **first child** = icon span, **second child** = text span.
4. **Width:** Only **width** is transitioned on container, gap, nav, and links. Duration 0.5s; **collapsed → no delay**, **expanded → 0.2s delay**.
5. **Text/titles:** Only **opacity** is transitioned. **Expanded → no delay** (fade in first). **Collapsed → 0.5s delay** (fade out after width shrinks).
6. **Icon:** First child span: **`position: absolute`**, **`left: 0.75rem`**, **`transition: none`**. Same padding as link’s left (0.75rem) so the icon stays fixed as the sidebar width changes.

Using this structure and CSS in any stack (React, Vue, plain HTML/JS) will give you the same smooth collapse and fixed-icon behavior.
