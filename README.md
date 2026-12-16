# El Tur Coptic

Ministry management platform with a React web app, a Flutter mobile app, and a shared Express and MongoDB REST API. It organizes students into six study groups and gives each group's administrators a scoped view of content, activities, attendance, tasks, and quizzes.

Live web app: https://eltur-coptic.vercel.app
API health check: https://eltur-coptic-api-server.vercel.app/api/health

## Architecture

- `backend/`: Express 5 REST API, 14 Mongoose models, JWT + HttpOnly cookie sessions, AES-256-GCM field encryption, Vercel Blob media uploads, Firebase Cloud Messaging push alerts, backup/restore scripts, and test suites.
- `frontend/`: React 19 + Vite 8 + Tailwind CSS 4 web client with build-time SSR prerendering, PDF.js Agpeya reader, Bible reader, Synaxarium calendar, and admin dashboards.
- `Mobile/`: Flutter mobile client (Android, iOS, Web, Windows, Linux, macOS) sharing the same REST API, Bible data, Synaxarium calendar, Agpeya and Gospel PDFs, and Firebase push notifications.
- `shared/`: Single source of truth for registration options (`registration-options.json`) synced across backend, web, and mobile.
- `scripts/`: Utility scripts including `sync-registration-options.mjs`.

## Prerequisites

- Node.js 24.x LTS (or newer)
- MongoDB database (Atlas or local MongoDB with TLS in production)
- Flutter SDK 3.x (for the mobile app)

## Environment Setup

1. Backend environment (`backend/.env`):
   Copy `backend/.env.example` to `backend/.env` and set:
   - `MONGODB_URI`: MongoDB connection string
   - `DB_NAME`: Database name (`eltor_coptic`)
   - `JWT_SECRET`: Random secret, at least 32 characters
   - `FIELD_ENCRYPTION_KEY`: 32-byte hex (64 chars) or base64 key for AES-256-GCM field encryption
   - `RATE_LIMIT_SECRET`: Random secret for rate-limit key hashing
   - `BLOB_READ_WRITE_TOKEN` and `BLOB_STORE_HOST`: Vercel Blob upload credentials
   - `FRONTEND_URL` and `CLIENT_ORIGIN`: Allowed web origins
   - `CRON_SECRET`: Secret for scheduled maintenance routes
   - `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON`: Optional Firebase Admin push credentials
   - `PORT` and `NODE_ENV`: Local port (default `8000`) and environment

2. Frontend environment (`frontend/.env`):
   Copy `frontend/.env.example` to `frontend/.env`:
   - `VITE_API_URL`: `http://localhost:8000/api` for local dev (leave unset in Vercel production so `/api` stays same-origin)
   - `VITE_SITE_URL`: Public canonical site URL (`https://eltur-coptic.vercel.app`)

## Install Dependencies

```bash
cd backend && npm ci
cd ../frontend && npm ci
cd ../Mobile && flutter pub get
```

## Database Checks and Migrations

```bash
cd backend
npm run check:db
npm run migrate:pending-media-cleanup
node scripts/migrate-admin-roles.js
```

## Run Locally

Start the API server:

```bash
cd backend && npm run dev
```

Start the web client in a second terminal:

```bash
cd frontend && npm run dev
```

Run the Flutter mobile app against the local API:

```bash
cd Mobile && flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8000/api
```

Health endpoints:
- `GET http://localhost:8000/health` (lightweight liveness check)
- `GET http://localhost:8000/api/health` (MongoDB readiness check)

## Test and Audit

```bash
cd backend && npm test
cd ../frontend && npm test && npm run lint
cd ../Mobile && flutter analyze && flutter test
```

## Production Build and Deployment

- Backend (`backend/`): Deploy to Vercel with root directory `backend` (`backend/vercel.json`) or run `npm start` on Node with graceful `SIGTERM`/`SIGINT` shutdown.
- Frontend (`frontend/`): Build with `cd frontend && npm run build` (outputs `dist/` with prerendered public routes, `robots.txt`, and `sitemap.xml`). Deploy to Vercel with root directory `frontend` (`frontend/vercel.json`).
- Mobile (`Mobile/`): Build release Android package with `cd Mobile && flutter build apk --release`.

## License

MIT License. See `LICENSE`.
