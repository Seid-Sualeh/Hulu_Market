# Hulu Market

Hulu Market is a monorepo-style project with two independent npm applications:

- `frontend/` — Next.js App Router, TypeScript, Tailwind CSS, and ESLint.
- `backend/` — Express.js and TypeScript API.

The frontend includes the Hulu Market navigation shell. Marketplace pages,
database, and ORM are not included. The backend exposes its health response at
`/health`, and the frontend exposes one at `/api/health`.

## Requirements

- Node.js 20.9 or later
- npm

## Run the frontend

In a terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs at <http://localhost:3000>. Its root route displays the
Hulu Market navigation shell.

## Run the backend

In a second terminal:

```powershell
cd backend
npm install
npm run dev
```

The backend runs at <http://localhost:4001>; check its health at
<http://localhost:4001/health>.

Copy the relevant `.env.example` to `.env` in an application folder to customize
its local configuration. The defaults work without an `.env` file.

## Production builds

Build and run each application from its own folder:

```powershell
# frontend
npm run build
npm run start

# backend
npm run build
npm start
```

## Managed database TLS

For production, configure `DATABASE_URL` (or `PRODUCTION_DATABASE_URL`) in the
backend deployment environment. If the managed MySQL provider uses a private
or self-signed certificate authority, also set `DB_SSL_CA` to the provider's
CA certificate in PEM format. In Render, add it as a multiline environment
variable using the CA certificate downloaded from your database provider.
Alternatively, set `DB_SSL_CA_PATH` to a PEM file path available to the backend.

The backend verifies the database certificate chain; do not disable certificate
verification. A `self-signed certificate in certificate chain` error means the
provider CA is missing or does not match. Database-backed API requests, including
sign-in and marketplace listings, will fail until the CA is configured correctly.

## Production file storage

Configure `STORAGE_PROVIDER=s3`, `S3_BUCKET_NAME`, `S3_REGION`,
`S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` in the backend deployment
environment. Set `S3_ENDPOINT` for S3-compatible providers that do not use the
default AWS endpoint; it may be a hostname or a full HTTP(S) URL (hostnames
default to HTTPS). Set `S3_REGION` to the storage provider's bucket region. Public
product covers and social channel images are stored in object storage and served
through the backend; local development keeps using local uploads. Existing
production image links that already return 404 must be uploaded again after
storage is configured.

## Structure

```text
frontend/
  app/                 Next.js App Router layout, landing page, and health route
  components/layout/   Reusable desktop and mobile sidebar navigation
  public/              Static assets
  .env.example         Frontend environment-variable example
  next.config.ts       Next.js configuration
  postcss.config.mjs   Tailwind/PostCSS integration
  tailwind.config.ts   Tailwind content and theme configuration
backend/
  src/
    app.ts             Express middleware and health route
    server.ts          Environment validation and HTTP server startup
  .env.example         Backend environment-variable example
  tsconfig.json        TypeScript build configuration
```

Each application has its own `package.json` and lockfile, so dependencies,
development servers, and production builds are managed independently. Generated
dependencies, build output, and environment files are excluded by the root
`.gitignore`; `.env.example` files are intentionally tracked.
