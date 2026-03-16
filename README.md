# 🐐 GOAT ERP - Video Production Management System

A comprehensive Enterprise Resource Planning (ERP) system designed specifically for video production companies.

## 🚀 Quick Start

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Open in browser
open http://localhost:3001
```

### 🔐 Test Login Credentials

| Email                 | Password      | Role            | Access             |
| --------------------- | ------------- | --------------- | ------------------ |
| `admin@goaterp.com`   | `password123` | Director        | Full Access        |
| `manager@goaterp.com` | `password123` | Project Manager | Project Management |
| `member@goaterp.com`  | `password123` | Team Member     | Task Access        |

---

## 📊 Project Status

### ✅ Completed Phases (9/12)

| Phase        | Status         | Description                      |
| ------------ | -------------- | -------------------------------- |
| **Phase 1**  | ✅ Complete    | Project Setup & Foundation       |
| **Phase 2**  | ✅ Complete    | Authentication & User Management |
| **Phase 3**  | ✅ Complete    | Database Schema & Models         |
| **Phase 4**  | ✅ Complete    | Dashboard System                 |
| **Phase 5**  | ✅ Complete    | Teams Management                 |
| **Phase 6**  | ✅ Complete    | Client Management                |
| **Phase 7**  | ✅ Complete    | Pipeline & Task Management       |
| **Phase 8**  | ✅ Complete    | Content Calendar                 |
| **Phase 9**  | ✅ Complete    | Asset Manager                    |
| **Phase 10** | 🔄 In Progress | Invoicing & Payments             |
| **Phase 11** | ⏳ Pending     | Real-time Notifications          |
| **Phase 12** | ✅ Complete    | Settings & Administration        |

---

## 🛠️ Tech Stack

### Frontend

- **Framework:** Next.js 15.5.4 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4
- **UI Components:** shadcn/ui
- **Icons:** Lucide React
- **Forms:** React Hook Form + Zod
- **State:** React Hooks

### Backend

- **API:** Next.js API Routes
- **Authentication:** NextAuth.js v5 (beta)
- **Database:** PostgreSQL (Prisma ORM)
- **Validation:** Zod
- **Password Hashing:** bcryptjs

### Development

- **Dev Server:** Turbopack
- **Package Manager:** npm
- **Linting:** ESLint
- **Type Checking:** TypeScript

---

## 📁 Project Structure

```
goat_erp/
├── prisma/
│   ├── schema.prisma          # Database schema
│   └── seed.ts                # Database seed data
├── src/
│   ├── app/                   # Next.js app directory
│   │   ├── api/              # API routes
│   │   │   ├── auth/         # Authentication endpoints
│   │   │   ├── dashboard/    # Dashboard stats
│   │   │   └── teams/        # Teams management
│   │   ├── auth/             # Auth pages (login, register)
│   │   ├── dashboard/        # Dashboard pages
│   │   │   └── analytics/    # Analytics dashboard
│   │   ├── teams/            # Teams management pages
│   │   └── layout.tsx        # Root layout
│   ├── components/           # React components
│   │   ├── auth/            # Auth components
│   │   ├── dashboard/       # Dashboard components
│   │   ├── teams/           # Teams components
│   │   └── ui/              # shadcn/ui components
│   ├── lib/                  # Utilities and libraries
│   │   ├── auth/            # Auth configuration
│   │   ├── db/              # Database client & services
│   │   ├── types/           # TypeScript types
│   │   ├── validations/     # Zod schemas
│   │   └── utils.ts         # Utility functions
│   └── types/               # Global type definitions
├── middleware.ts             # Route protection middleware
├── docs/                      # Documentation folder
│   ├── DATABASE_SETUP.md     # Database setup guide
│   ├── TESTING_GUIDE.md      # Comprehensive testing guide
│   └── changelog/            # Version changelogs
└── package.json              # Dependencies and scripts
```

---

## 🎯 Key Features

### Implemented Features ✅

#### Authentication & Authorization

- ✅ Email/password authentication
- ✅ User registration with role selection
- ✅ Role-based access control (6 roles)
- ✅ Protected routes with middleware
- ✅ JWT session management
- ✅ User profile display

#### Dashboard System

- ✅ Role-specific dashboards
- ✅ Dynamic KPI cards
- ✅ Quick action buttons
- ✅ Recent activity feed
- ✅ Analytics dashboard with charts
- ✅ Performance metrics
- ✅ Responsive design

#### Teams Management

- ✅ Create, edit, delete teams
- ✅ Add/remove team members
- ✅ Member role management (manager/member)
- ✅ Team search and filtering
- ✅ Grid/list view toggle
- ✅ Team statistics and overview
- ✅ Member directory with search

#### UI/UX

- ✅ Modern, clean interface
- ✅ Responsive design (mobile-friendly)
- ✅ Dark mode support
- ✅ Loading states
- ✅ Toast notifications
- ✅ Modal dialogs
- ✅ Consistent color scheme

#### Client Management ✅

- ✅ Client profiles with contact info
- ✅ Project tracking per client
- ✅ Video inventory management
- ✅ Client account management
- ✅ Team assignment to clients
- ✅ Client status management (active/closed)

#### Pipeline & Task Management ✅

- ✅ Customizable pipeline stages
- ✅ Shoot pipeline cards with stage tracking
- ✅ Task assignment system
- ✅ Daily todos management
- ✅ Deadline tracking
- ✅ Task filtering and search

#### Content Calendar ✅

- ✅ Calendar views (month view)
- ✅ Shoot scheduling
- ✅ Deadline tracking
- ✅ Team color coding
- ✅ Shoot status management (scheduled, completed, cancelled, postponed)
- ✅ Past date shoot booking

#### Asset Manager ✅

- ✅ Asset management page
- ✅ Reel management
- ✅ Video inventory tracking
- ✅ Status tracking

### Upcoming Features ⏳

#### Phase 10: Invoicing & Payments

- Invoice generation
- Payment tracking
- Revenue reporting
- Client billing
- Invoice templates
- Financial analytics

#### Phase 10: Invoicing & Payments

- Invoice generation
- Payment tracking
- Revenue reporting
- Client billing
- Invoice templates
- Financial analytics

#### Phase 11: Real-time Notifications

- WebSocket integration
- Real-time updates
- Task notifications
- Approval alerts
- Deadline reminders
- System notifications

#### Phase 12: Settings & Administration

- System configuration
- User management
- Role permissions
- Email templates
- Backup and restore
- Audit logs

---

## 🗄️ Database Setup

### PostgreSQL Installation

```bash
# macOS (Homebrew)
brew install postgresql
brew services start postgresql

# Ubuntu/Debian
sudo apt install postgresql
sudo systemctl start postgresql
```

### Database Configuration

1. Create database:

```bash
psql -U postgres
CREATE DATABASE goat_erp;
\q
```

2. Configure environment variables:

```bash
# Create .env file
cp .env.example .env

# Update DATABASE_URL
DATABASE_URL="postgresql://username:password@localhost:5432/goat_erp?schema=public"
```

3. Run migrations:

```bash
npm run db:generate  # Generate Prisma client
npm run db:push      # Create database tables
npm run db:seed      # Populate with sample data
```

For detailed instructions, see [docs/DATABASE_SETUP.md](docs/DATABASE_SETUP.md)

---

## 📚 Available Scripts

```bash
# Development
npm run dev          # Start dev server with Turbopack

# Database
npm run db:generate  # Generate Prisma client
npm run db:push      # Push schema to database
npm run db:seed      # Seed database with sample data
npm run db:studio    # Open Prisma Studio GUI

# Build & Production
npm run build        # Build for production
npm start            # Start production server

# Linting
npm run lint         # Run ESLint
```

---

## 👥 User Roles & Permissions

### Role Hierarchy

1. **Director** (Highest)

   - Full system access
   - Create/edit/delete teams, clients, projects
   - View all analytics and reports
   - Manage system settings

2. **Project Manager**

   - Manage projects and teams
   - Assign tasks
   - View analytics
   - Create invoices

3. **Team Manager**

   - Manage team members
   - Assign tasks to team
   - View team analytics

4. **Team Member**

   - View assigned tasks
   - Update task status
   - Upload assets

5. **Accountant**

   - Manage invoices
   - View financial reports
   - Track payments

6. **Client** (Lowest)
   - View own projects
   - Approve deliverables
   - View project timeline

---

## 🧪 Testing

### Automated Tests

```bash
# Run all automated endpoint tests
curl -s http://localhost:3001/api/auth/session
curl -s http://localhost:3001/api/auth/providers
```

### Manual Testing

Follow the comprehensive [docs/TESTING_GUIDE.md](docs/TESTING_GUIDE.md) for:

- Authentication flow testing
- Dashboard functionality
- Teams management
- Role-based access control
- UI/UX testing
- Responsive design testing

---

## 🐛 Known Issues

### Database Connection

- PostgreSQL connection not yet configured
- System falls back to mock data automatically
- All features work with mock data
- Setup required for production use

### Pending Features

- Invoicing system (Phase 10) - In Progress
- Real-time notifications (Phase 11)

---

## 📖 Documentation

- [docs/TESTING_GUIDE.md](docs/TESTING_GUIDE.md) - Complete testing checklist
- [docs/DATABASE_SETUP.md](docs/DATABASE_SETUP.md) - PostgreSQL setup instructions
- [docs/Application-Architecture.md](docs/Application-Architecture.md) - Complete architecture documentation
- [docs/changelog/](docs/changelog/) - Version changelogs
- [Prisma Docs](https://www.prisma.io/docs) - Database ORM documentation
- [Next.js Docs](https://nextjs.org/docs) - Framework documentation
- [shadcn/ui Docs](https://ui.shadcn.com) - UI component library

---

## 🤝 Contributing

This is a custom ERP system built for video production companies. For feature requests or bug reports, please document them properly.

---

## 📄 License

Private project - All rights reserved

---

## 🎯 Roadmap

### Current Sprint (Phase 10)

- [ ] Invoice generation
- [ ] Payment tracking
- [ ] Revenue reporting
- [ ] Client billing
- [ ] Invoice templates

### Future Sprints

- Real-time notifications (Phase 11)

---

## 💡 Tips

### First Time Setup

1. Clone the repository
2. Run `npm install`
3. Start with `npm run dev`
4. Login with test credentials
5. Explore the features

### Development Workflow

1. Make changes to components
2. Hot reload updates automatically
3. Test in browser
4. Check console for errors
5. Commit changes

### Database Workflow

1. Modify `prisma/schema.prisma`
2. Run `npm run db:generate`
3. Run `npm run db:push`
4. Test migrations
5. Update seed data if needed

---

## 🚀 Deployment

### Preparation

1. Set up PostgreSQL database
2. Configure environment variables
3. Run database migrations
4. Build the application
5. Deploy to hosting platform

### Recommended Platforms

- **Vercel** - Best for Next.js apps
- **Railway** - Easy PostgreSQL hosting
- **AWS** - Full control
- **DigitalOcean** - Cost-effective

---

## 📞 Support

For questions or issues:

1. Check [TESTING_GUIDE.md](TESTING_GUIDE.md)
2. Review [DATABASE_SETUP.md](DATABASE_SETUP.md)
3. Check browser console for errors
4. Check server terminal for logs

---

**Built with ❤️ for video production teams**

**Version:** 0.1.0 (Alpha)  
**Last Updated:** December 2024  
**Status:** 🔄 Active Development
