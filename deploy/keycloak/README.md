# Keycloak for Fishtank

A small Keycloak with the `fishtank` realm: the `fishtank` client (login with PKCE), the `fishtank-admin` role, and tokens
that carry the user's roles in `roles`. Fishtank uses Auth0, see [deploy/auth0](../auth0/README.md).
This is the alternative to host ourselves, Fishtank itself was not run against it yet.

## Running it

Make `.env` in this folder, it is not committed:

```bash
(umask 077; for n in KEYCLOAK_DB_PASSWORD KEYCLOAK_ADMIN_PASSWORD FISHTANK_CLIENT_SECRET; do echo "$n=$(openssl rand -hex 24)"; done > .env; printf 'KEYCLOAK_ADMIN=admin\nKEYCLOAK_URL=http://localhost:8081\nFISHTANK_URL=http://localhost:5050\n' >> .env)
```

```bash
docker compose up -d --build
```

The admin console is at http://localhost:8081/admin once http://localhost:9001/health/ready answers 200.
Check that logins and tokens work, with a user it makes and removes again:

```bash
python3 check_login.py
```

The realm is only imported when it does not exist yet, later changes to `fishtank-realm.json` need the console,
or a fresh start with `docker compose down -v`, which deletes every user.

## Memory

Keycloak needs about 355 MB with a 96 MB heap, the smallest that worked, and its database about 40 MB more.
On 2026-12-26 it was tried next to Fishtank on the 1 GB server (e2-micro) and does not fit: after seven minutes it was
still setting up its database, and Fishtank's catalogue took 18 seconds and more while the server swapped.
Give it a server with at least 2 GB.
