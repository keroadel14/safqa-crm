# Deployment

## Topology
Browser → **same-origin** `/api/*` and `/hubs/*` → API container (port 8080) → PostgreSQL.
The refresh cookie is `SameSite=Strict` and scoped to `/api/v1/auth`, so the SPA and the API must look like one site to the browser: use the Vercel rewrites in `frontend/vercel.json`, the nginx proxy in `frontend/nginx.conf`, or the Vite dev proxy. Calling the API from another domain directly will not keep users signed in (by design).

## Required configuration (API)
`ConnectionStrings__Default` (strong password ≥ 12 chars), `Jwt__Key` (≥ 32 random bytes), `Cors__Origins__0` (your site), `App__FrontendBaseUrl` (same site), `DataProtection__KeysPath` (persistent volume) and, on an empty database, `SEED_ADMIN_EMAIL` + `SEED_ADMIN_PASSWORD`. The process refuses to start otherwise. Optional: `Email__*`, `Auth__Google__*`, `Auth__GitHub__*`.

## Reverse proxies and client IPs
`X-Forwarded-*` is honoured **only** from trusted proxies, otherwise rate limiting could be bypassed by spoofing. Set `ForwardedHeaders__KnownNetworks__0=<CIDR of your proxy>` (the compose file trusts the docker bridge range for the nginx container). For platforms with unknown proxy addresses (Back4App) set `ForwardedHeaders__TrustAllProxies=true` **and make sure the API port is reachable only through the platform proxy**. Social sign-in additionally needs the correct scheme (`https`) to build redirect URIs, so forwarded headers must be trusted there.

## Vercel (frontend) + Back4App (API) + Neon/PostgreSQL
1. API container from the root `Dockerfile` (non-root user, port 8080, key volume `/var/lib/safqa/keys`).
2. Environment variables as above. Run the migrations from your machine against the target (`SAFQA_DESIGN_CONNECTION=... dotnet ef database update`) or let the first start apply them.
3. `frontend/vercel.json` rewrites `/api/*` and `/hubs/*` to the API. **Vercel rewrites do not proxy WebSockets**, so SignalR falls back to long polling there.
4. Persist `DataProtection__KeysPath`; otherwise password-reset links stop working after each restart.

## Social sign-in (optional)
Create an OAuth app and register the redirect URI on the API's public address:
* Google: `https://<site>/api/v1/auth/external/signin-google`
* GitHub: `https://<site>/api/v1/auth/external/signin-github`

Users are never created automatically: an administrator creates the account first (same e-mail). Microsoft sign-in is intentionally not offered: its e-mail claim cannot be trusted without per-tenant verification, so it would need an explicit account-linking screen first. The one-time exchange codes live in memory, so social sign-in assumes a **single API instance** (a shared cache is required to scale out).

## Docker Compose
`docker compose --profile full up -d --build`. The compose file has no usable default secrets: `JWT_KEY` and `POSTGRES_PASSWORD` come from `.env`; the API refuses weak values. The database port is bound to 127.0.0.1.

## Rotating leaked credentials
See [SECRET-ROTATION.md](SECRET-ROTATION.md).
