# Deploying the Sunaidi WhatsApp platform

Three services run from this one repo:

| Service   | What it is                     | Host (recommended) | Public? |
| --------- | ------------------------------ | ------------------ | ------- |
| **web**   | Next.js dashboard              | Vercel             | yes     |
| **api**   | NestJS API + webhook endpoint  | Railway            | yes     |
| **worker**| BullMQ job processors (sending)| Railway            | no      |

Shared backing services (already set up):

- **Database** — Supabase project `yatvhctxhfclrboxznag` (Tokyo). The `whatsapp`
  schema is migrated; a `Workspace` row is seeded.
- **Redis** — Upstash (Tokyo), with eviction set to `noeviction`. Use its
  `rediss://` URL (TLS).

---

## Environment variables by service

Set these in each host's dashboard. **Never commit real values.** `DATABASE_URL`
/ `DIRECT_URL` + password come from Supabase → **Connect** → **ORM / Prisma**.

### api (Railway)
```
NODE_ENV=production
API_PORT=8080                 # must match the port you expose in Railway networking
DATABASE_URL=postgresql://postgres.<ref>:<PW>@<pooler-host>:6543/postgres?pgbouncer=true
DIRECT_URL=postgresql://postgres:<PW>@db.yatvhctxhfclrboxznag.supabase.co:5432/postgres
REDIS_URL=rediss://default:<token>@<name>.upstash.io:6379   # note rediss:// (TLS)
INTERNAL_API_KEY=<random 32-byte hex, e.g. openssl rand -hex 32>
WHATSAPP_GRAPH_API_VERSION=v23.0
WHATSAPP_ACCESS_TOKEN=<from Meta, later>
WHATSAPP_WEBHOOK_VERIFY_TOKEN=<you choose, used when subscribing the webhook>
WHATSAPP_APP_SECRET=<from Meta, later>
WHATSAPP_APP_ID=<from Meta, later — only for media-header templates>
```

### worker (Railway)
```
NODE_ENV=production
DATABASE_URL=<same as api>
DIRECT_URL=<same as api>
REDIS_URL=<same as api>
```

### web (Vercel)
```
NEXT_PUBLIC_API_URL=https://<your-api-domain>      # the api's public URL
API_BASE_URL=https://<your-api-domain>             # same; used server-side
INTERNAL_API_KEY=<same value as the api>
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co # for per-user login (Supabase Auth)
NEXT_PUBLIC_SUPABASE_ANON_KEY=<Supabase anon/publishable key>
```
> `NEXT_PUBLIC_*` values are baked in at build time — set them before the first
> build, and redeploy if they change.
>
> Dashboard login is **per-user via Supabase Auth**: each agent signs in with
> their own email + password. Create accounts in Supabase → **Authentication →
> Users** (or send invites). There is no shared passcode.

---

## 1. Railway — api + worker

1. Create a Railway account and a new **project**, linked to the GitHub repo
   `Sunaidiexpo225/sunaidi-whatsapp`.
2. **Service 1 (api):** New Service → Deploy from the repo. In Settings →
   Build, set **Dockerfile Path = `Dockerfile.api`**. Add the api env vars
   above. Under **Networking**, generate a public domain and set the exposed
   port to **8080** (matching `API_PORT`).
3. **Service 2 (worker):** New Service from the same repo. Set **Dockerfile
   Path = `Dockerfile.worker`**. Add the worker env vars. No public domain
   needed.
4. Pick the Railway region closest to Tokyo (Singapore if Tokyo isn't offered).

## 2. Vercel — web

1. Create a Vercel account, **Add New → Project**, import the same GitHub repo.
2. Set **Root Directory = `apps/web`** (Framework auto-detects as Next.js).
   Leave install/build commands at their Next.js defaults — Vercel installs the
   pnpm workspace from the repo root automatically.
3. Add the web env vars above (using the api's public Railway URL).
4. Deploy.

## 3. Verify

- Open the Vercel URL → you should get the login gate; the `DASHBOARD_PASSWORD`
  lets you in.
- The dashboard's data screens should load through the api.
- Railway logs: api prints `API listening on port 8080`; worker starts its
  queue processors with no errors.

## 4. Later — go live on WhatsApp

- Add a Meta pilot number → create a `whatsapp.PhoneNumber` row (WABA id, phone
  number id, access token) for one VDMS event.
- Fill `WHATSAPP_*` env on api + worker and redeploy.
- Point one VDMS event's badge call at `POST <api>/outbound/templates` with the
  `x-api-key: <INTERNAL_API_KEY>` header, replacing its WATI call.
