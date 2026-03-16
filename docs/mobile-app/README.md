# 📱 GOAT ERP - Mobile App Documentation

**Version:** 1.0  
**Last Updated:** December 2024

---

## Overview

This folder contains comprehensive documentation for the GOAT ERP mobile application development. The mobile app is being built from scratch using React Native (Expo) and will complement the existing Next.js web application.

---

## Documentation Structure

### 1. [Mobile App Development Plan](./01_MOBILE_APP_DEVELOPMENT_PLAN.md)

**Purpose**: Complete development plan for the React Native mobile app

**Contents**:
- Tech stack and dependencies
- Project structure
- Development phases (8 phases, 10 weeks)
- Core features by phase
- Role-based access control
- Navigation structure
- State management (Redux)
- Offline support
- Push notifications
- Real-time updates (SSE)
- Testing strategy
- Deployment plan

**Target Audience**: Mobile app developers, project managers

---

### 2. [Backend API Development Plan](./02_BACKEND_API_DEVELOPMENT_PLAN.md)

**Purpose**: Complete API development plan for mobile-specific endpoints

**Contents**:
- API architecture
- Request tracking strategy
- Mobile-specific endpoints (by phase)
- Authentication (JWT)
- Pagination implementation
- Error handling
- Real-time updates (SSE)
- Push notifications
- Testing strategy

**Target Audience**: Backend developers, API architects

---

### 3. [UI/UX Design Documentation](./03_UI_UX_DESIGN_DOCUMENTATION.md)

**Purpose**: Complete design system and UI specifications

**Contents**:
- Design principles
- Color system (matching web app)
- Typography
- Spacing & layout
- Component library
- Screen designs (all screens)
- Navigation patterns
- Animations & transitions
- Accessibility

**Target Audience**: UI/UX designers, frontend developers

---

### 4. [API Architecture Documentation](./04_API_ARCHITECTURE_DOCUMENTATION.md)

**Purpose**: Technical architecture documentation

**Contents**:
- Current API architecture (web)
- Mobile API architecture
- Authentication architecture
- Request flow
- Response format
- Error handling
- Pagination
- Real-time updates
- Caching strategy
- Security

**Target Audience**: Backend developers, architects

---

### 5. [Request Tracking Implementation](./05_REQUEST_TRACKING_IMPLEMENTATION.md)

**Purpose**: Implementation plan for tracking mobile vs web requests

**Contents**:
- Tracking strategy (Option C: Path + Header)
- Mobile app implementation
- Backend implementation
- Analytics integration
- Monitoring & logging

**Target Audience**: Backend developers, DevOps

---

## Quick Start

### For Mobile App Developers

1. Read [Mobile App Development Plan](./01_MOBILE_APP_DEVELOPMENT_PLAN.md)
2. Review [UI/UX Design Documentation](./03_UI_UX_DESIGN_DOCUMENTATION.md)
3. Set up Expo project
4. Begin Phase 1: Foundation & Authentication

### For Backend Developers

1. Read [Backend API Development Plan](./02_BACKEND_API_DEVELOPMENT_PLAN.md)
2. Review [API Architecture Documentation](./04_API_ARCHITECTURE_DOCUMENTATION.md)
3. Review [Request Tracking Implementation](./05_REQUEST_TRACKING_IMPLEMENTATION.md)
4. Begin Phase 1: Foundation endpoints

### For Project Managers

1. Review all documents for overview
2. Focus on development phases and timelines
3. Track progress against phases

---

## Development Phases Summary

### Phase 1: Foundation & Authentication (Week 1-2)
- ✅ Set up project
- ✅ Authentication
- ✅ Basic navigation
- ✅ API client

### Phase 2: Dashboard & Tasks (Week 3-4)
- ⏳ Dashboard screens
- ⏳ Task management
- ⏳ Daily todos

### Phase 3: Attendance (Week 5)
- ⏳ Attendance marking
- ⏳ Attendance calendar
- ⏳ Leave requests

### Phase 4: Calendar & Shoots (Week 6)
- ⏳ Calendar view
- ⏳ Shoot details

### Phase 5: Teams (Week 7)
- ⏳ Teams list
- ⏳ Team details

### Phase 6: Notifications & Real-Time (Week 8)
- ⏳ Push notifications
- ⏳ SSE real-time updates

### Phase 7: Profile & Settings (Week 9)
- ⏳ Profile screen
- ⏳ Settings

### Phase 8: Polish & Testing (Week 10)
- ⏳ Error handling
- ⏳ Testing
- ⏳ Performance optimization

---

## Key Decisions

### Tech Stack

- **Framework**: React Native (Expo)
- **State Management**: Redux Toolkit
- **Navigation**: React Navigation
- **Forms**: React Hook Form + Zod
- **API Client**: Axios
- **Offline**: Redux Persist + AsyncStorage
- **Push Notifications**: Expo Notifications (FCM + APNS)
- **Real-Time**: Server-Sent Events (SSE)

### Architecture

- **Mobile Endpoints**: `/api/mobile/*`
- **Authentication**: JWT tokens
- **Request Tracking**: Path + Headers (Option C)
- **Analytics**: Google Analytics

### Design

- **Style**: Modern & Minimal
- **Colors**: Match web app (OKLCH color space)
- **Navigation**: Bottom tabs
- **Components**: Material Design 3

---

## API Endpoints Status

### ✅ Implemented

- `POST /api/auth/mobile/login`
- `GET /api/mobile/dashboard/stats`
- `GET /api/mobile/tasks`
- `GET /api/mobile/tasks/:id`
- `POST /api/mobile/tasks`
- `PATCH /api/mobile/tasks/:id`
- `DELETE /api/mobile/tasks/:id`

### ⏳ To Be Implemented

- Daily todos endpoints
- Attendance endpoints
- Calendar endpoints
- Shoots endpoints
- Teams endpoints
- Notifications endpoints
- User profile endpoints

See [Backend API Development Plan](./02_BACKEND_API_DEVELOPMENT_PLAN.md) for complete list.

---

## Request Tracking

### Strategy: Option C (Path + Header)

**Path-Based**:
- All mobile requests: `/api/mobile/*`
- All web requests: `/api/*`

**Header-Based**:
- Mobile requests include: `X-Platform: mobile`
- Additional headers:
  - `X-App-Version: 1.0.0`
  - `X-Device-Type: ios|android`
  - `X-Device-ID: <unique-id>`

See [Request Tracking Implementation](./05_REQUEST_TRACKING_IMPLEMENTATION.md) for details.

---

## Role-Based Access

### Team Member
- View own dashboard, tasks, attendance
- Mark attendance
- Update task status

### Team Manager
- All Team Member features
- View team details
- Assign tasks
- View team clients

### Project Manager
- All Team Manager features
- View all teams
- View all projects

### Director
- Full access to all features

### Accountant
- View invoices
- View financial data

### Client
- View assigned projects
- View shoots timeline

---

## Next Steps

1. **Review Documentation**: All team members review relevant docs
2. **Set Up Environment**: Initialize Expo project
3. **Begin Phase 1**: Start with foundation and authentication
4. **Track Progress**: Use phases as milestones
5. **Iterate**: Follow agile development practices

---

## Support & Questions

For questions or clarifications:
1. Review relevant documentation
2. Check existing web app implementation
3. Consult with team leads
4. Document decisions and updates

---

## Version History

- **v1.0** (December 2024): Initial documentation created

---

**Last Updated**: December 2024  
**Status**: Documentation Complete - Ready for Development

