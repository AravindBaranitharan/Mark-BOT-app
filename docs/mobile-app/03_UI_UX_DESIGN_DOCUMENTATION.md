# 🎨 GOAT ERP - Mobile App UI/UX Design Documentation

**Version:** 1.0  
**Last Updated:** December 2024  
**Design Style:** Modern & Minimal  
**Platform:** iOS & Android

---

## Table of Contents

1. [Design Principles](#design-principles)
2. [Color System](#color-system)
3. [Typography](#typography)
4. [Spacing & Layout](#spacing--layout)
5. [Components](#components)
6. [Screen Designs](#screen-designs)
7. [Navigation Patterns](#navigation-patterns)
8. [Animations & Transitions](#animations--transitions)
9. [Accessibility](#accessibility)

---

## Design Principles

### Core Principles

1. **Modern & Minimal**: Clean, uncluttered interface
2. **Consistency**: Match web app design language
3. **Accessibility**: High contrast, readable text
4. **Performance**: Fast loading, smooth animations
5. **Responsive**: Works on all screen sizes
6. **Intuitive**: Easy to understand and navigate

### Design Language

- **Material Design 3** (Android) / **Human Interface Guidelines** (iOS)
- **Card-based layouts** for content organization
- **Bottom navigation** for primary actions
- **Swipe gestures** for quick actions
- **Pull-to-refresh** for data updates

---

## Color System

### Primary Colors (From Web App)

Based on the web app's color scheme using OKLCH color space:

#### Light Mode

```typescript
{
  // Primary
  primary: "oklch(0.205 0 0)",           // #333333 (Dark gray/black)
  primaryForeground: "oklch(0.985 0 0)", // #FAFAFA (Light gray/white)
  
  // Secondary
  secondary: "oklch(0.97 0 0)",         // #F7F7F7 (Very light gray)
  secondaryForeground: "oklch(0.205 0 0)", // #333333
  
  // Background
  background: "oklch(1 0 0)",           // #FFFFFF (White)
  foreground: "oklch(0.145 0 0)",       // #252525 (Dark text)
  
  // Card
  card: "oklch(1 0 0)",                 // #FFFFFF
  cardForeground: "oklch(0.145 0 0)",  // #252525
  
  // Muted
  muted: "oklch(0.97 0 0)",            // #F7F7F7
  mutedForeground: "oklch(0.556 0 0)", // #8E8E8E (Gray text)
  
  // Accent
  accent: "oklch(0.97 0 0)",           // #F7F7F7
  accentForeground: "oklch(0.205 0 0)", // #333333
  
  // Destructive
  destructive: "oklch(0.577 0.245 27.325)", // Red for errors
  
  // Border
  border: "oklch(0.922 0 0)",          // #EBEBEB (Light border)
  
  // Input
  input: "oklch(0.922 0 0)",           // #EBEBEB
  
  // Ring (Focus)
  ring: "oklch(0.708 0 0)",            // #B5B5B5
}
```

#### Dark Mode

```typescript
{
  // Primary
  primary: "oklch(0.922 0 0)",         // #EBEBEB (Light gray)
  primaryForeground: "oklch(0.205 0 0)", // #333333
  
  // Secondary
  secondary: "oklch(0.269 0 0)",       // #444444 (Dark gray)
  secondaryForeground: "oklch(0.985 0 0)", // #FAFAFA
  
  // Background
  background: "oklch(0.145 0 0)",      // #252525 (Dark)
  foreground: "oklch(0.985 0 0)",      // #FAFAFA (Light text)
  
  // Card
  card: "oklch(0.205 0 0)",            // #333333
  cardForeground: "oklch(0.985 0 0)",  // #FAFAFA
  
  // Muted
  muted: "oklch(0.269 0 0)",           // #444444
  mutedForeground: "oklch(0.708 0 0)", // #B5B5B5
  
  // Accent
  accent: "oklch(0.269 0 0)",          // #444444
  accentForeground: "oklch(0.985 0 0)", // #FAFAFA
  
  // Destructive
  destructive: "oklch(0.704 0.191 22.216)", // Red for errors
  
  // Border
  border: "oklch(1 0 0 / 10%)",        // White with 10% opacity
  
  // Input
  input: "oklch(1 0 0 / 15%)",         // White with 15% opacity
  
  // Ring (Focus)
  ring: "oklch(0.556 0 0)",           // #8E8E8E
}
```

### Status Colors

```typescript
{
  // Task Status
  todo: "#3B82F6",        // Blue
  inProgress: "#F59E0B",  // Amber
  completed: "#10B981",   // Green
  cancelled: "#EF4444",  // Red
  
  // Attendance Status
  present: "#10B981",     // Green
  absent: "#EF4444",      // Red
  leave: "#8B5CF6",       // Purple
  workFromHome: "#06B6D4", // Cyan
  holiday: "#F59E0B",     // Amber
  
  // Shoot Status
  scheduled: "#3B82F6",   // Blue
  completed: "#10B981",   // Green
  cancelled: "#EF4444",   // Red
  postponed: "#F59E0B",  // Amber
}
```

### Team Colors

Use the same team color palette from the web app for calendar events and team identification.

---

## Typography

### Font Family

- **Primary Font**: Poppins (matching web app)
- **Fallback**: System default (San Francisco on iOS, Roboto on Android)

### Font Sizes

```typescript
{
  xs: 12,      // Small labels, captions
  sm: 14,      // Body text, secondary info
  base: 16,    // Default body text
  lg: 18,      // Subheadings
  xl: 20,      // Headings
  "2xl": 24,   // Large headings
  "3xl": 30,   // Page titles
  "4xl": 36,   // Hero text
}
```

### Font Weights

```typescript
{
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
}
```

### Line Heights

```typescript
{
  tight: 1.2,
  normal: 1.5,
  relaxed: 1.75,
}
```

---

## Spacing & Layout

### Spacing Scale

```typescript
{
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  "2xl": 48,
  "3xl": 64,
}
```

### Layout Constants

```typescript
{
  // Screen Padding
  screenPadding: 16,
  
  // Card Padding
  cardPadding: 16,
  cardGap: 12,
  
  // Bottom Tab Height
  tabBarHeight: 60,
  
  // Header Height
  headerHeight: 56,
  
  // Border Radius
  radius: {
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
    full: 9999,
  },
}
```

---

## Components

### Button

**Variants**:
- `primary`: Primary action button
- `secondary`: Secondary action button
- `outline`: Outlined button
- `ghost`: Text-only button
- `destructive`: Delete/danger actions

**Sizes**:
- `sm`: Small (height: 32px)
- `md`: Medium (height: 40px)
- `lg`: Large (height: 48px)

**States**:
- Default
- Pressed
- Disabled
- Loading

### Card

**Structure**:
- Container with rounded corners
- Optional header
- Content area
- Optional footer

**Variants**:
- `default`: Standard card
- `elevated`: With shadow
- `outlined`: With border

### Input

**Types**:
- Text
- Email
- Password
- Number
- Date
- Search

**States**:
- Default
- Focused
- Error
- Disabled

### Badge

**Variants**:
- `default`: Gray
- `primary`: Primary color
- `success`: Green
- `warning`: Amber
- `error`: Red
- `info`: Blue

### Loading States

**Skeleton Loaders**:
- Card skeleton
- List item skeleton
- Text skeleton
- Image skeleton

**Spinners**:
- Small (20px)
- Medium (32px)
- Large (48px)

---

## Screen Designs

### 1. Splash Screen

**Layout**:
```
┌─────────────────────┐
│                     │
│                     │
│    [App Logo]       │
│                     │
│   GOAT ERP          │
│                     │
│                     │
│                     │
└─────────────────────┘
```

**Elements**:
- App logo (centered)
- App name below logo
- Loading indicator (optional)
- Background: Primary color or gradient

**Duration**: 2-3 seconds

---

### 2. Onboarding Screens

**Structure**: 3-4 screens with swipe navigation

**Screen 1: Welcome**
```
┌─────────────────────┐
│  [Illustration]     │
│                     │
│  Welcome to         │
│  GOAT ERP           │
│                     │
│  Manage your tasks, │
│  attendance, and    │
│  shoots on the go   │
│                     │
│  [Skip]  [Next →]   │
└─────────────────────┘
```

**Screen 2: Tasks**
```
┌─────────────────────┐
│  [Illustration]     │
│                     │
│  Manage Tasks       │
│                     │
│  View and update    │
│  your tasks and     │
│  todos anytime      │
│                     │
│  [← Back]  [Next →] │
└─────────────────────┘
```

**Screen 3: Attendance**
```
┌─────────────────────┐
│  [Illustration]     │
│                     │
│  Mark Attendance    │
│                     │
│  Check in and out   │
│  with a single tap  │
│                     │
│  [← Back]  [Next →] │
└─────────────────────┘
```

**Screen 4: Get Started**
```
┌─────────────────────┐
│  [Illustration]     │
│                     │
│  Ready to Start?    │
│                     │
│  Login to access    │
│  your dashboard     │
│                     │
│  [← Back]  [Get Started] │
└─────────────────────┘
```

**Indicators**: Dots at bottom showing current screen

---

### 3. Login Screen

**Layout**:
```
┌─────────────────────┐
│  [Menu]  [Logo]     │  ← Header
├─────────────────────┤
│                     │
│  Welcome Back       │
│  Sign in to continue│
│                     │
│  Email               │
│  [________________]  │
│                     │
│  Password            │
│  [________________]  │
│  [👁]                │
│                     │
│  [Forgot Password?] │
│                     │
│  [Sign In]           │
│                     │
│  ────────────────   │
│                     │
│  Don't have account?│
│  [Contact Admin]     │
│                     │
└─────────────────────┘
```

**Elements**:
- Logo at top
- Email input
- Password input (with show/hide toggle)
- Forgot password link
- Sign in button
- Contact admin link (if registration not allowed)

**Validation**:
- Show errors below inputs
- Disable button until valid
- Show loading state on submit

---

### 4. Dashboard Screen (Home Tab)

**Layout**:
```
┌─────────────────────┐
│ [☰] Dashboard [🔔3] │  ← Header
├─────────────────────┤
│                     │
│  ┌───────────────┐  │
│  │ Today's Stats │  │
│  │               │  │
│  │ Tasks: 5      │  │
│  │ Attendance: ✓ │  │
│  └───────────────┘  │
│                     │
│  My Todos for Today │
│  ┌───────────────┐  │
│  │ Task 1        │  │
│  │ Client: ABC   │  │
│  │ [QC] [Done]   │  │
│  └───────────────┘  │
│  ┌───────────────┐  │
│  │ Task 2        │  │
│  │ Client: XYZ   │  │
│  │ [QC] [Done]   │  │
│  └───────────────┘  │
│                     │
│  Upcoming Shoots    │
│  ┌───────────────┐  │
│  │ Shoot 1       │  │
│  │ Dec 15, 10 AM │  │
│  └───────────────┘  │
│                     │
│  [Home] [Teams] [📅] [✓] [👤] │  ← Bottom Tabs
└─────────────────────┘
```

**Role-Specific Content**:

**Team Member**:
- Today's todos
- Today's attendance status
- Upcoming shoots
- Pending tasks count

**Team Manager**:
- Team stats
- Team todos
- Team attendance summary
- Upcoming shoots

**Project Manager**:
- All teams overview
- Project stats
- Upcoming shoots
- Pending approvals

**Director**:
- Global stats
- All teams overview
- Revenue overview
- Recent activity

---

### 5. Tasks Screen

**Layout**:
```
┌─────────────────────┐
│ [☰] Tasks [🔔3]     │  ← Header
├─────────────────────┤
│ [All] [Todo] [Done] │  ← Filters
├─────────────────────┤
│                     │
│  ┌───────────────┐  │
│  │ Task Title    │  │
│  │ Description   │  │
│  │ Status: Todo  │  │
│  │ Due: Dec 15   │  │
│  └───────────────┘  │
│                     │
│  ┌───────────────┐  │
│  │ Task Title 2  │  │
│  │ Description   │  │
│  │ Status: Done  │  │
│  └───────────────┘  │
│                     │
│  [Load More]        │
│                     │
│  [Home] [Teams] [📅] [✓] [👤] │  ← Bottom Tabs
└─────────────────────┘
```

**Features**:
- Filter by status
- Pull to refresh
- Infinite scroll
- Tap to view details

---

### 6. Attendance Screen

**Layout**:
```
┌─────────────────────┐
│ [☰] Attendance      │  ← Header
├─────────────────────┤
│                     │
│  ┌───────────────┐  │
│  │ Today         │  │
│  │               │  │
│  │ Status: ✓     │  │
│  │ Check-in: 9AM │  │
│  │               │  │
│  │ [Check Out]    │  │
│  └───────────────┘  │
│                     │
│  ┌───────────────┐  │
│  │ Calendar      │  │
│  │               │  │
│  │ [Month View]  │  │
│  └───────────────┘  │
│                     │
│  [Request Leave]    │
│                     │
│  [Home] [Teams] [📅] [✓] [👤] │  ← Bottom Tabs
└─────────────────────┘
```

**Features**:
- Mark attendance button
- Check-in/check-out
- Calendar view
- Leave request button

---

### 7. Calendar Screen

**Layout**:
```
┌─────────────────────┐
│ [☰] Calendar [🔔3]  │  ← Header
├─────────────────────┤
│  December 2024      │  ← Month Header
│  [←]        [→]     │
├─────────────────────┤
│  S  M  T  W  T  F  S│  ← Week Days
│  ─────────────────  │
│  1  2  3  4  5  6  7│  ← Calendar Grid
│  8  9 10 11 12 13 14│
│ 15[16]17 18 19 20 21│  ← [16] = Selected
│ 22 23 24 25 26 27 28│
│ 29 30 31            │
├─────────────────────┤
│  Today's Shoots     │
│  ┌───────────────┐  │
│  │ Shoot 1       │  │
│  │ 10:00 AM     │  │
│  │ Client: ABC   │  │
│  └───────────────┘  │
│                     │
│  [Home] [Teams] [📅] [✓] [👤] │  ← Bottom Tabs
└─────────────────────┘
```

**Features**:
- Month view calendar
- Color-coded shoots by team
- Tap date to see shoots
- Swipe to change months

---

### 8. Teams Screen

**Layout**:
```
┌─────────────────────┐
│ [☰] Teams [🔔3]     │  ← Header
├─────────────────────┤
│                     │
│  ┌───────────────┐  │
│  │ Team Name     │  │
│  │ Members: 5    │  │
│  │ Clients: 3    │  │
│  └───────────────┘  │
│                     │
│  ┌───────────────┐  │
│  │ Team Name 2   │  │
│  │ Members: 8    │  │
│  │ Clients: 5    │  │
│  └───────────────┘  │
│                     │
│  [Home] [Teams] [📅] [✓] [👤] │  ← Bottom Tabs
└─────────────────────┘
```

**Role-Based**:
- **Team Member/Manager**: Show only their team
- **Project Manager/Director**: Show all teams

---

### 9. Profile Screen

**Layout**:
```
┌─────────────────────┐
│ [☰] Profile         │  ← Header
├─────────────────────┤
│                     │
│    [Avatar]         │
│    User Name        │
│    user@email.com   │
│                     │
│  ┌───────────────┐  │
│  │ Edit Profile  │  │
│  └───────────────┘  │
│  ┌───────────────┐  │
│  │ Change Password│  │
│  └───────────────┘  │
│  ┌───────────────┐  │
│  │ Notifications │  │
│  └───────────────┘  │
│  ┌───────────────┐  │
│  │ About         │  │
│  └───────────────┘  │
│  ┌───────────────┐  │
│  │ Logout        │  │
│  └───────────────┘  │
│                     │
│  [Home] [Teams] [📅] [✓] [👤] │  ← Bottom Tabs
└─────────────────────┘
```

**Features**:
- Profile picture (tap to change)
- Edit profile
- Change password
- Notification settings
- About/Version info
- Logout

---

## Navigation Patterns

### Bottom Tab Navigation

- **Always visible** at bottom
- **5 tabs**: Home, Teams, Calendar, Attendance, Profile
- **Badges** on Home (tasks) and Calendar (shoots)
- **Active state** with primary color

### Stack Navigation

- **Push** new screens on top
- **Back button** in header
- **Swipe back** gesture (iOS)
- **Deep linking** support

### Modal Presentation

- **Full screen modals** for forms
- **Bottom sheets** for quick actions
- **Alert dialogs** for confirmations

---

## Animations & Transitions

### Screen Transitions

- **Push**: Slide from right (default)
- **Modal**: Slide from bottom
- **Fade**: For overlays

### Loading States

- **Skeleton loaders**: Pulse animation
- **Spinners**: Rotating animation
- **Progress bars**: Linear animation

### Interactions

- **Button press**: Scale down (0.95)
- **Card tap**: Slight elevation
- **Pull to refresh**: Bounce animation
- **Swipe actions**: Smooth slide

---

## Accessibility

### Text

- **Minimum font size**: 14px
- **High contrast**: WCAG AA compliant
- **Readable fonts**: Clear, sans-serif

### Touch Targets

- **Minimum size**: 44x44 points
- **Spacing**: Adequate spacing between targets

### Screen Readers

- **Labels**: All interactive elements labeled
- **Hints**: Descriptive hints for actions
- **States**: Announce state changes

### Color

- **Not color-only**: Use icons + color
- **Contrast**: Sufficient contrast ratios
- **Dark mode**: Full dark mode support

---

## Component Library

### Reusable Components

1. **Button**: Primary, secondary, outline, ghost
2. **Card**: Default, elevated, outlined
3. **Input**: Text, email, password, search
4. **Badge**: Status indicators
5. **Avatar**: User profile pictures
6. **Loading**: Spinner, skeleton, progress
7. **Modal**: Full screen, bottom sheet
8. **Alert**: Success, error, warning, info
9. **List**: Item list with actions
10. **Calendar**: Month view, event display

---

## Design Assets

### Icons

- **Lucide Icons** (matching web app)
- **Custom icons** for app-specific features
- **System icons** for platform-specific actions

### Images

- **Splash screen**: App logo
- **Onboarding**: Illustrations
- **Empty states**: Illustrations
- **Error states**: Illustrations

### Colors

- Export color palette as JSON/TypeScript
- Use design tokens for consistency

---

## Implementation Notes

1. **Use React Native Paper** for Material Design components
2. **Customize theme** to match web app colors
3. **Use Reanimated** for smooth animations
4. **Test on both platforms** (iOS and Android)
5. **Support dark mode** from day one
6. **Optimize images** for performance
7. **Use vector icons** for scalability

---

**Last Updated**: December 2024  
**Status**: Design Complete - Ready for Implementation

