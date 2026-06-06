# Deployment Guide — Outreach Pipeline

This guide describes how to deploy the Automated Cold Outreach Pipeline to production environments.

## Architecture Overview

The system consists of three main components:
1. **Next.js Web App:** Handles the frontend dashboard interface and provides HTTP APIs for starting pipelines, checking statuses, and managing approvals.
2. **BullMQ Worker Process:** A separate Node.js daemon running in the background that consumes asynchronous tasks (e.g. API queries, AI generation, email sending) from a Redis queue.
3. **Database & Cache:** PostgreSQL for persistent campaign records, and Redis for BullMQ queue management and caching.

---

## 1. Database & Cache Setup

### PostgreSQL
- Spin up a managed PostgreSQL database (e.g. AWS RDS, Supabase, Neon).
- Run Prisma migrations to initialize schemas:
  ```bash
  npx prisma db push
  ```

### Redis
- Deploy a Redis instance (e.g. AWS ElastiCache, Upstash, Redis Labs).
- Ensure the connection string format is `redis://<username>:<password>@<host>:<port>`.

---

## 2. Environment Variables configuration

Add these variables to your production environment (e.g., Vercel, Heroku, Render):

```env
# Database & Cache
DATABASE_URL=postgresql://user:pass@host:5432/db?schema=public
REDIS_URL=redis://user:pass@host:6379

# NextAuth
NEXTAUTH_URL=https://your-domain.com
NEXTAUTH_SECRET=generate-a-secure-random-string

# Ocean.io (Lookalike search)
OCEAN_API_KEY=your_real_ocean_api_key
OCEAN_API_URL=https://api.ocean.io/v1

# Prospeo (Contact finder)
PROSPEO_API_KEY=your_real_prospeo_key
PROSPEO_API_URL=https://api.prospeo.io/v1

# EazyReach (Email resolution)
EAZYREACH_API_KEY=your_real_eazyreach_key
EAZYREACH_API_URL=https://api.eazyreach.com/v1

# Brevo (Email SMTP)
BREVO_API_KEY=your_real_brevo_smtp_key
BREVO_SENDER_EMAIL=outreach@100lanki.site
BREVO_SENDER_NAME="Lead Sales Representative"

# Google Generative AI (Gemini API)
GOOGLE_GENERATIVE_AI_API_KEY=your_real_gemini_key

# Pipeline Configuration
DRY_RUN=false # Set to false in production to send real emails!
MAX_COMPANIES=5
MAX_CONTACTS_PER_COMPANY=3
```

---

## 3. Deploying the Web App (Next.js)

The frontend is a standard Next.js application. You can host it on Vercel, Render, AWS Amplify, or a custom VPS.

To build and run:
```bash
npm run build
npm run start
```

---

## 4. Deploying the Background Workers

The workers run asynchronously in a separate process to prevent blockages on Next.js serverless functions.

To launch the worker daemon:
```bash
npx tsx workers/index.ts
```

### Production Process Management (PM2)
On a VPS, manage the processes with PM2 to ensure they restart automatically on crash or reboot:

```bash
# Start Next.js App
pm2 start npm --name "next-web" -- run start

# Start Worker Daemon
pm2 start npx --name "outreach-worker" -- tsx workers/index.ts
```

---

## 5. Production Readiness Checklists

1. **Verify `DRY_RUN` Configuration:** Set `DRY_RUN=false` only when fully tested and ready to dispatch real emails to prospects.
2. **SMTP Domain Verification:** Ensure your domain `100lanki.site` is verified and authenticated (DKIM/SPF) inside your Brevo dashboard.
3. **API Rate-Limiting:** Monitor rate limits for external services (Ocean, Prospeo, EazyReach, Gemini) and adjust worker concurrency options in `workers/pipeline.worker.ts` if limits are exceeded.
