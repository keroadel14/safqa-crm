# Secret rotation & Git history cleanup

## Exposed in Git history (commit `e27e5c3`, 2026-11-10) — treat as COMPROMISED
The repository is public. These values were committed in `src/Safqa.API/appsettings.json` and must be rotated even though they were removed from the latest commit:

| Secret | Action (owner only) |
|---|---|
| Neon PostgreSQL password for role `neondb_owner` (`OLD-NEON-HOST`) | Neon console → Roles → reset password (or create a new least-privilege role and delete `neondb_owner`'s old password). Update the `ConnectionStrings__Default` env var on Back4App. Review Neon logs/data for unauthorised access. |
| JWT signing key `SafqaSecretKey…` (also hard-coded as a fallback in the old `Program.cs`) | Generate a new one: `openssl rand -base64 48`; set `Jwt__Key` on Back4App. All existing sessions become invalid (intended). |
| Demo account passwords (`Safqa@Admin2026!` …) | If any demo seed ever ran against the live Neon database, **delete those users** (admin@safqa.com, manager@…, ahmed@…, sarah@…) or reset their passwords. The old code seeded them on EVERY start. |

Order: 1) rotate DB password + JWT key, 2) deploy this branch, 3) delete/reset demo users, 4) clean history.

## Cleaning Git history (do NOT run without owner approval; rewrites shared history)
```bash
pip install git-filter-repo
git clone --mirror https://github.com/keroadel14/safqa-crm.git && cd safqa-crm.git
printf '<OLD_DB_PASSWORD>==>REMOVED\n<OLD_JWT_KEY>==>REMOVED\n' > ../replacements.txt
git filter-repo --replace-text ../replacements.txt
git push --force --mirror          # then ask collaborators to re-clone; GitHub caches/forks may still hold old objects
```
History cleanup does not un-leak the secret: rotation (above) is what protects you.

## Local/production configuration
Secrets live only in environment variables (`ConnectionStrings__Default`, `Jwt__Key`, `Email__Password`, `SEED_ADMIN_PASSWORD`). The API refuses to start in non-Development environments with a missing/short/placeholder JWT key or a missing connection string.
