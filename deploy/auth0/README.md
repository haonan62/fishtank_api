# Auth0 for Fishtank

People log in at [Auth0](https://auth0.com), with Google, or also with an email address and password. Auth0 knows who they are and which
roles they have, Fishtank decides what a role may do. Without the settings below Fishtank keeps its own usernames and passwords.

## Setting up a tenant

Needs the [Auth0 cli](https://github.com/auth0/auth0-cli), logged in with `auth0 login`. From the project root, for local use:

```bash
python3 deploy/auth0/setup.py development http://localhost:5050 .env
```

It makes an application for that address, turns on logins with Google for it (and with an email
address and password when `--email` is added), installs the Action in `add-roles.js`,
and writes the settings to `.env`, which is not committed. Use another name, address and file for the live site.
Start Fishtank with them:

```bash
(set -a; . ./.env; set +a; .venv/bin/flask --app fishtank run --debug --port 5050)
```

| Setting | |
| --- | --- |
| `FISHTANK_OIDC_ISSUER` | the provider, exactly as it calls itself. Turns all of this on |
| `FISHTANK_OIDC_CLIENT_ID`, `FISHTANK_OIDC_CLIENT_SECRET` | the application at the provider |
| `FISHTANK_URL` | the public address of the site, without a path |
| `FISHTANK_SECRET_KEY` | encrypts the refresh tokens in the database, changing it logs everyone out within minutes |
| `FISHTANK_OIDC_ROLES_CLAIM` | where the id token lists the roles, `roles` when not set |
| `FISHTANK_OIDC_ADMIN_ROLE` | the role that makes someone an admin, `fishtank-admin` when not set |

## Making someone an admin

Role management is not part of Auth0's free plan, so roles are in the user's `app_metadata`, which users cannot change.
In the dashboard, under User Management > Users, set it to `{"roles": ["fishtank-admin"]}`, or with the user's id:

```bash
auth0 api patch "users/<user id>" --data '{"app_metadata": {"roles": ["fishtank-admin"]}}'
```

It counts in Fishtank within five minutes, taking it away as well. Roles cannot be changed in Fishtank itself any more.

## Accounts made before

Link them, or their owners start with a new empty account. The user logs in once at Auth0 to get an id there. If they did
so in Fishtank, remove that new account first:

```bash
flask --app fishtank link-login <username> "<user id>"
```

## Before the live site uses it

- Google logins use Auth0's shared test keys until the tenant has its own Google client id and secret.
- Logins with an email address need an email provider for password resets, Auth0's own is for testing only.
- Scripts can no longer get a token with a username and password, the api has no login for them yet.
