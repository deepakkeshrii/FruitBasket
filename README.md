# FruitBasket

FruitBasket is a full-stack fruit commerce application for retail and wholesale customers, with staff tools for managing orders, inventory, orchard harvests, procurement, and delivery.

## Live demo

Explore the deployed storefront: [fruitbaskets.vercel.app](https://fruitbaskets.vercel.app/).

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Requirements](#requirements)
- [Run locally](#run-locally)
- [Useful commands](#useful-commands)
- [Architecture and security](#architecture-and-security)
- [API](#api)
- [Current limitations](#current-limitations)

## Features

- Retail storefront, product search, cart, checkout, and cash-on-delivery orders.
- Wholesale registration and approval, with orchard-only products, minimum quantities, and tiered pricing enforced by the API.
- Role-based admin screens for orders, products, inventory, orchard operations, purchasing, suppliers, staff, reviews, and reports.
- Delivery workflow for assigning orders, recording delivery, and reconciling cash collected.
- Product reviews with verified-purchase checks and staff moderation.
- Server-sent events for live order and operations updates.
- Audit logging, request validation, rate limiting, CSRF protection, and session-based authentication.

## Tech stack

| Area | Technologies |
|---|---|
| Frontend | Next.js 16 App Router, React 19, TypeScript, Bootstrap 5, SCSS |
| Backend | Node.js 24+, Express 5, TypeScript, Zod |
| Database | MySQL-compatible database (MySQL or MariaDB), InnoDB, `mysql2` |

## Project structure

```text
backend/    Express API, database migrations, seed scripts, and tests
frontend/   Next.js storefront and admin application
```

## Requirements

- Node.js 24 or newer and npm.
- MySQL or MariaDB. On Windows, XAMPP includes MariaDB.

## Run locally

Start MySQL/MariaDB first. The default local settings expect it on `127.0.0.1:3306`.

### 1. Configure and start the backend

From the project root, open a terminal:

```powershell
cd backend
Copy-Item .env.example .env
npm ci
```

Edit `backend/.env` if your database host, port, user, or password differs from the defaults. Then create the database, apply migrations, seed local demo data, and start the API:

```powershell
npm run db:setup
npm run dev
```

The API is available at `http://localhost:4000/api/v1`. Check its health endpoint at `http://localhost:4000/api/v1/health`.

### 2. Configure and start the frontend

In a second terminal from the project root:

```powershell
cd frontend
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000`. The frontend's `BACKEND_URL` defaults to `http://localhost:4000`; Next.js proxies API and upload requests through the frontend origin.

The first build may need internet access to download the configured Google Fonts.

## Demo data

`npm run db:setup` adds sample data for local development. Seeded users share the password configured by `SEED_DEFAULT_PASSWORD` in your private `backend/.env`; choose your own value rather than publishing or reusing a demo password. Seeded accounts are for local testing only. The API refuses to seed when `NODE_ENV=production`.

## Useful commands

Run backend commands from `backend/` and frontend commands from `frontend/`.

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm start` | Start the built application |
| `npm run typecheck` | Run TypeScript checks |
| `npm test` *(backend only)* | Prepare the test database and run API tests |

Backend database commands:

| Command | Purpose |
|---|---|
| `npm run db:create` | Create the configured database if it does not exist |
| `npm run db:migrate` | Apply pending SQL migrations |
| `npm run db:seed` | Add reference and demo data (development only) |
| `npm run db:setup` | Create, migrate, and seed the database |
| `npm run db:reset` | Drop and recreate the configured database; refuses in production |

The test setup recreates a separate database named `fruitbasket_test` by default. Configure a local test database before running tests; never point test configuration at production data.

## Architecture and security

- The browser calls the Next.js app on one origin; Next.js rewrites `/api/v1/*` and `/uploads/*` to the Express API.
- The API validates request data, checks authorization on the server, and uses parameterized SQL queries.
- Passwords are hashed. Session tokens are stored as hashes and sent in secure, HTTP-only cookies in production.
- State-changing requests require a CSRF token. Rate limits protect API and authentication routes.
- Production configuration requires a database password and enforces TLS for database connections.
- SQL migrations in `backend/src/db/migrations/` are the source of truth for the schema.

Keep `.env` and `.env.local` files private. They are ignored by Git; commit the `.env.example` templates instead. If a credential is ever committed, revoke or rotate it—removing the file alone does not remove it from Git history.

## API

The REST API is served under `/api/v1`; its health endpoint is `GET /api/v1/health`. Routes are defined in [`backend/src/routes/index.ts`](backend/src/routes/index.ts), with request validation in `backend/src/validators/`.

## Current limitations

- Cash on delivery is the only payment method.
- Order emails and password-reset emails are not configured.
- Product illustrations and some contact details are placeholders.
- Uploaded product images are stored on the API server's local filesystem; persistent hosting requires external object storage.
- Real-time events are held in memory, so the API currently expects a single running instance.

## Production considerations

Before using this application with real customers, use production-grade database credentials and backups, external persistent storage for uploads, and configure email and a payment provider as needed. Remove demo data and verify the full order, authorization, and recovery workflows in a staging environment first.
