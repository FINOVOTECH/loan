# Deploying Loan Ledger to Render

This repo ships a **Render Blueprint** (`render.yaml`) that provisions everything
in one click: a managed PostgreSQL database, the Node/Express API, and the React
static frontend.

## 1. Push to your personal GitHub repo

The code is already committed locally. Point it at your own repo and push:

```bash
cd "/Volumes/Extreme SSD/Loan"
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

(If `git push` is blocked in your assistant session, run it yourself in a terminal.)

## 2. Create the Render Blueprint

1. Sign in at <https://dashboard.render.com>.
2. **New +** → **Blueprint**.
3. Connect your GitHub account and select the repo you just pushed.
4. Render reads `render.yaml` and shows 3 resources: `loan-db`, `loan-api`, `loan-web`.
5. You'll be prompted for the two `sync: false` values on **loan-api**:
   - `SEED_ADMIN_EMAIL` — the admin login email you want (e.g. `you@yourdomain.com`)
   - `SEED_ADMIN_PASSWORD` — a strong initial password
6. Click **Apply**. Render then:
   - creates the Postgres DB,
   - builds the API (`npm ci && npm run build`),
   - runs migrations + seeds the admin (`preDeployCommand`),
   - starts the API (`node dist/server.js`),
   - builds the frontend with `VITE_API_URL` auto-pointed at the API,
   - publishes the static site.

`JWT_SECRET` and `TOTP_ENCRYPTION_KEY` are generated automatically by Render.

## 3. First login

- Open the **loan-web** URL Render gives you (e.g. `https://loan-web.onrender.com`).
- Log in with the seed admin email/password from step 5.
- You'll be forced to enrol TOTP 2FA — scan the QR with Google Authenticator / Authy.
- Use the **Change password** link in the sidebar to rotate the seed password.

## 4. (Recommended) Lock down CORS

The API defaults to `CORS_ORIGIN=*` so the frontend works immediately. This is
safe (auth is a Bearer JWT, no cookies) but you can tighten it:

- In Render → **loan-api** → **Environment** → set
  `CORS_ORIGIN = https://loan-web.onrender.com` (your actual frontend URL) → save.
  The API redeploys automatically.

## Notes

- **Free tier**: Render's free web services sleep after inactivity (first request
  after idle is slow) and free Postgres expires after 90 days. For real use, bump
  `loan-api` and `loan-db` to a paid plan in `render.yaml` (`plan: starter` / `basic`).
- **Migrations** live in `api/db/migrations/`. Add new numbered `.sql` files; they
  run automatically on the next deploy via `preDeployCommand`.
- **Custom domain**: add it under the `loan-web` service → Settings → Custom Domains.
  Then set `CORS_ORIGIN` to that domain.

## Local development

```bash
# Postgres via Docker (or use a local install)
docker compose up -d
cd api && npm install && npm run migrate && npm run seed && npm run dev   # :4000
cd web && npm install && npm run dev                                       # :5173
```

The dev frontend leaves `VITE_API_URL` unset and calls `/api`, which Vite proxies
to `http://localhost:4000`.
