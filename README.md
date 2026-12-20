# MEGAMAX

**Enterprise Management System**

MEGAMAX is a web-based enterprise management system designed to manage users, roles, permissions, user groups, authentication sessions, security settings, and audit logs through a centralized dashboard.

## 1. Project Overview

MEGAMAX provides a centralized administration platform with role-based access control (RBAC), individual user permissions, session management, and security monitoring.

### Main Features

- User Management
- Role Management
- Role-Based Access Control (RBAC)
- Individual User Permissions
- Permission Groups
- Authentication and Session Management
- Session Revocation
- Security Settings
- Login Protection
- Password Policy Enforcement
- Audit Logs
- Protected Owner Account

## 2. Technology Stack

| Component             | Technology                          |
| --------------------- | ----------------------------------- |
| Frontend              | React 19                            |
| Full-stack Framework  | Next.js 16                          |
| Programming Language  | JavaScript                          |
| Backend               | Next.js App Router API              |
| Database              | MariaDB 10.4                        |
| Database Driver       | mysql2                              |
| Authentication        | Custom session-based authentication |
| Password Hashing      | Argon2                              |
| Session Token Hashing | SHA-256                             |
| Styling               | CSS                                 |
| Version Control       | Git and GitHub                      |
| Deployment Target     | Vercel                              |

## 3. System Architecture

MEGAMAX uses a full-stack Next.js architecture. The frontend and backend are maintained within the same application.

```text
                 USER
                  |
                  v
          REACT FRONTEND
          (Next.js Pages)
                  |
                  v
          NEXT.JS API ROUTES
          (Backend / API)
                  |
                  v
          AUTHENTICATION
          AND PERMISSION
             VALIDATION
                  |
                  v
             MYSQL2
          DATABASE DRIVER
                  |
                  v
             MARIADB
             DATABASE
```

### Frontend

The frontend is developed using React and Next.js.

Responsibilities:

- Display the administration dashboard.
- Provide user management interfaces.
- Display roles and permissions.
- Manage permission groups.
- Display active sessions.
- Manage security settings.
- Display audit logs.
- Communicate with backend APIs using HTTP requests.

### Backend

The backend is implemented using Next.js App Router API routes.

Responsibilities:

- Handle frontend API requests.
- Validate user authentication.
- Enforce permissions.
- Process user and role management operations.
- Manage sessions.
- Update security settings.
- Record audit log events.
- Communicate with the database.

### Database

MEGAMAX V2 currently uses **MariaDB 10.4.32** as its relational database management system.

The application communicates with MariaDB through the `mysql2` Node.js driver.

Database name:

`megamax_db`

Main database tables:

- users
- roles
- pages
- permissions
- role_permissions
- user_permissions
- permission_groups
- group_permissions
- user_groups
- sessions
- security_settings
- audit_logs
- login_attempts

## 4. API Architecture

The backend exposes API endpoints through Next.js App Router.

Main API modules:

| API Endpoint                | Purpose                     |
| --------------------------- | --------------------------- |
| `/api/auth/login`           | User authentication         |
| `/api/auth/logout`          | User logout                 |
| `/api/auth/me`              | Retrieve authenticated user |
| `/api/auth/setup`           | Initial account setup       |
| `/api/auth/change-password` | Change password             |
| `/api/admin/users`          | User management             |
| `/api/admin/roles`          | Role management             |
| `/api/admin/permissions`    | Permission management       |
| `/api/admin/groups`         | Permission group management |
| `/api/admin/sessions`       | Session management          |
| `/api/admin/security`       | Security settings           |
| `/api/admin/audit-logs`     | Audit log retrieval         |
| `/api/health`               | Application health check    |

API requests are processed by backend route handlers. Protected endpoints validate the current session and required permissions before performing database operations.

## 5. Authentication and Security

MEGAMAX uses custom session-based authentication.

Security implementation includes:

- Argon2 password hashing.
- Cryptographically generated session tokens.
- SHA-256 hashing of session tokens before database storage.
- HTTP-only session cookies.
- Idle session expiration.
- Absolute session expiration.
- Maximum active session limits.
- Login attempt tracking.
- Account lockout settings.
- Password complexity requirements.

## 6. Role-Based Access Control

The system supports four main roles:

| Role          | Description                                      |
| ------------- | ------------------------------------------------ |
| Owner         | Full system control                              |
| Administrator | Administrative management                        |
| Manager       | Assigned management permissions                  |
| Staff         | Limited access according to assigned permissions |

The permission system supports:

1. Role-based permissions.
2. Individual user permissions.
3. Permission groups.
4. Explicit Allow and Deny permissions.
5. Default-deny access control.
6. Protected Owner account restrictions.

The Owner role has a special permission bypass.

## 7. Database Connection

The application uses environment variables to configure its MariaDB connection.

Create a `.env.local` file in the project root:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_database_user
DB_PASSWORD=your_database_password
DB_NAME=megamax_db
DB_SSL=false
```

**Important:** Never commit `.env.local` or expose database passwords in GitHub.

## 8. Local Development Setup

### Prerequisites

- Node.js 22 or compatible version.
- npm.
- MariaDB 10.4 or compatible version.
- Git.

### Clone the Repository

```bash
git clone https://github.com/Sabry-m/megamax.git
```

### Navigate to the Project

```bash
cd megamax
```

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Create `.env.local` and configure the database connection.

### Start Development Server

```bash
npm run dev
```

Open:

http://localhost:3000

### Production Build

```bash
npm run build
```

## 9. Project Structure

```text
megamax-next/
│
├── public/
│
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── admin/
│   │   │   │   ├── audit-logs/
│   │   │   │   ├── groups/
│   │   │   │   ├── permissions/
│   │   │   │   ├── roles/
│   │   │   │   ├── security/
│   │   │   │   ├── sessions/
│   │   │   │   └── users/
│   │   │   │
│   │   │   ├── auth/
│   │   │   └── health/
│   │   │
│   │   ├── dashboard/
│   │   │   ├── audit-logs/
│   │   │   ├── groups/
│   │   │   ├── permissions/
│   │   │   ├── roles/
│   │   │   ├── security/
│   │   │   ├── sessions/
│   │   │   └── users/
│   │   │
│   │   ├── globals.css
│   │   └── layout.js
│   │
│   ├── components/
│   │   └── dashboard/
│   │       └── DashboardSidebar.js
│   │
│   └── lib/
│       ├── auth/
│       └── db.js
│
├── .env.local
├── .gitignore
├── package.json
├── next.config.mjs
└── README.md
```

## 10. Deployment

The planned production deployment architecture is:

| Component   | Platform                               |
| ----------- | -------------------------------------- |
| Source Code | GitHub                                 |
| Frontend    | Vercel                                 |
| Backend API | Vercel Next.js Functions               |
| Database    | Cloud-hosted MySQL-compatible database |

The cloud database must be configured before production deployment. Database credentials should be added through the hosting platform's environment variable settings.

## 11. Project Status

Completed modules:

- Dashboard and shared navigation.
- User Management.
- Role Management.
- Permission Management.
- Permission Groups.
- Session Management.
- Security Settings.
- Audit Logs.
- User account deletion controls.

Upcoming work:

- Final security and permission testing.
- Cloud database migration.
- Vercel deployment.
- Production verification.
- Future Task Management and Notifications modules.

## 12. Repository

GitHub: https://github.com/Sabry-m/megamax

**MEGAMAX V2 — Enterprise Management System**
