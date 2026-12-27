# Contributing

Thanks for helping the fish live in harmony. This page covers how the code is laid out and how to make a change.

## Setup

Python 3.11 or newer.

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e ".[fishbase]"
```

`-e` installs the `fishtank` package in place, so your edits apply without reinstalling and `data/fish.db` is found
next to the package. `[fishbase]` adds pyarrow, which only the FishBase import needs.

```bash
flask --app fishtank run --debug
```

```bash
python -m unittest -v
```

The web ui lives in `frontend/` (React, TypeScript, Vite, Tailwind), Node 20.19 or newer:

```bash
cd frontend
npm ci
npm run dev
```

`npm run dev` serves the ui on http://localhost:5173 and forwards api calls to the Flask app on port 5000, so run both.
The login cookie is marked Secure, which Chrome and Firefox accept on http://localhost. If your browser does not keep
you logged in over plain http, start Flask with `FISHTANK_SECURE_COOKIES=0`.
`npm test` runs the ui's unit tests, `npm run build` type checks and writes `frontend/dist/`, which Flask then serves itself.

The app creates its own database at `instance/fishtank.db` (or `FISHTANK_DATABASE`) on first start.
Delete that file to start over from `data/fish.db`.
To try the admin endpoints locally, run `flask --app fishtank create-admin <username>`.

## Layout

```
fishtank/                 the app, one python package
  __init__.py             create_app(), loads the app only when one is made
  app.py                  the Flask app factory: blueprints, errors, the database, security headers, gzip, the built ui
  pages.py                titles and link previews of the ui's pages, robots.txt and sitemap.xml
  cli.py                  flask commands: create-admin, set-role, backup
  backup.py               a checked, compressed copy of the database, and removing older copies
  db.py                   the peewee database, BaseModel, time helpers, setting up the app's database
  migrations.py           versioned schema upgrades (sqlite user_version), python -m fishtank.migrations
  catalogue_updates.py    brings changes of data/fish.db to an app database that already exists
  fishbase_import.py      imports a FishBase release into a copy of the database
  picture_import.py       finds licensed pictures for fish without one (Wikimedia Commons, iNaturalist, GBIF)
  api/                    http layer, one Flask blueprint per resource
    common.py             ApiError, json helpers, login_required / admin_required, the current user,
                          session cookies and csrf, check_rate_limit
    auth.py               /auth: register, login, logout, me, password change, removing the account
    fish.py               /fish: listing for everyone, create / change / remove for admins
    fishtanks.py          /fishtanks: create, simulate (add / remove fish), save
    diary.py              /fishtanks/<key>/diary: water tests, water changes and notes, the new tank guide
    catalogue_cache.py    keeps the compressed catalogue until a fish or picture changes
    users.py              /users: admins list users and change roles
    review.py             suggestions from users, the catalogue as csv, the audit log
    health.py             /healthz and /readyz for monitoring tools
  models/                 database tables (peewee models)
    fish.py               Fish and FishPicture, including the compatibility rules between two fish
    user.py               User and AuthToken
    rate_limit.py         RateLimit, attempts counted in the database, and the limits of the app
    fishtank_record.py    a stored fishtank and the fish in it, sharing and copying it
    diary.py              the diary entries of a fishtank
    review.py             temperament suggestions from users and the audit log of admin changes
  simulation/             the fishtank logic, no http or storage concerns
    fishtank.py           Fishtank: adding / removing fish with checks, the maximum diversity search
    stocking.py           how full a tank is, and advice on schooling groups and room to swim
    equipment.py          which filter and heater suit a tank
    conflicts.py          every reason a fish cannot join a tank, agrees with Fish.coexist_together
    water.py              compares measured water with what the fish need
    cycling.py            the new tank guide: which step a tank is at, from its water tests
    fishdao.py            Fishdao: all fish loaded from the database, by name and by id
    errors.py             the errors raised when fish cannot live together
tests/                    unittest tests, run with python -m unittest
  api_test_case.py        base class for http tests, each test gets its own copy of the database
  test_security.py        session cookies and csrf, rate limits, password change, account removal, security headers
scripts/                  one-off scripts that are not part of the app
frontend/                 the web ui
  src/api/                the api client and the shapes of its answers, the only place that calls fetch
  src/auth/               who is logged in, logging in and out, changing the password, removing the account
  src/lib/                logic without ui: fish wording, water ranges, the catalogue, visitor tanks
  src/components/         shared pieces: aquarium, fish detail, filters, dialogs, buttons
  src/pages/              one file per page, admin/ holds the admin portal
  public/icons/           the app icons, maskable.svg is the source of the full-bleed ones
  vite.config.ts          the build, and what the service worker keeps for offline use
data/fish.db              the committed fish database, the app never writes to it
data/other_species.json   the plants, shrimp and snails, read when the app starts
deploy/nginx.conf         https in front of the app, see Deployment in README.md
gunicorn.conf.py          the server settings in production
BACKLOG.md                what comes after the launch
```

Only `api/`, `cli.py` and `__init__.py` know about Flask and http. Below them, `simulation/` works on `Fish` from
`models/fish.py`, and `models/fishtank_record.py` turns a stored fishtank into a `Fishtank` and back. Nothing
outside `api/` imports from `api/`. Keep requests, status codes and json in `api/`, so the simulation can be used
and tested without a web server.

## Making changes

- **A new page**: add it under `frontend/src/pages/` and a route in `frontend/src/App.tsx`. Use the colours in
  `frontend/src/index.css` by name (`bg-surface`, `text-muted`, `text-brand`...), so dark mode keeps working.
- **A new endpoint**: add a route to the blueprint of its resource in `fishtank/api/`, or a new module with its
  own `blueprint` that you register in `create_app`. Raise `ApiError(message, status_code)` for errors, return
  `success(...)` otherwise. Add tests under `tests/` built on `ApiTestCase`.
  The ui logs in with a cookie, so every request that changes something must come from `frontend/src/api/client.ts`,
  which adds the csrf token. Something anyone can do over and over without logging in (like creating a visitor's
  fishtank) gets a `RateLimit` in `fishtank/models/rate_limit.py`, checked with `check_rate_limit`.
- **Changing an answer of the api**: installed apps and phones keep old versions of the ui for a while, so add
  fields and endpoints rather than renaming or removing them. If one has to go, keep the old one until no supported
  version of the ui uses it.
- **Offline**: the service worker keeps the built ui and the catalogue (`GET /fishtank_api/fish`), everything else
  needs a connection. Something new that should work offline gets a `runtimeCaching` entry in `frontend/vite.config.ts`,
  never for answers that belong to one user. Check offline changes with `npm run build` and the app served by Flask,
  `npm run dev` runs without the service worker.
- **App icons**: they are made from `frontend/public/favicon.svg` and `frontend/public/icons/maskable.svg`. On a Mac,
  `qlmanage -t -s 512 -o <folder> <file>.svg` renders a 512 px png and `sips -z <size> <size>` resizes it.
- **A schema change**: never edit an existing upgrade step. Add `upgrade_to_version_N` to `fishtank/migrations.py`,
  register it in `UPGRADE_STEPS`, bump `LATEST_VERSION`, update the matching peewee model, and test the step in
  `tests/test_migrations.py`. Then upgrade the committed database and replace it:

  ```bash
  python -m fishtank.migrations data/fish.db /tmp/fish.db && mv /tmp/fish.db data/fish.db
  ```

  App databases that already exist pick up the step the next time the app starts.
  A step that rebuilds the `fish` or `fish_picture` table has to make its triggers again (version 11), without them the
  kept catalogue would go stale.
- **Plants, shrimp and snails**: add them to `data/other_species.json`, no migration needed. Never change or reuse a `key`, tanks
  store it. Look at the picture before you add it, and check that its licence allows showing it. What fish eat or dig up is in
  `fishtank/simulation/other_species.py`.
- **Fish data**: a change to `data/fish.db` reaches existing databases the next time the app starts, except where an admin
  changed the same value (`fishtank/catalogue_updates.py`). `data/fish.db` is binary, so two branches that both change it cannot be merged. Coordinate before
  changing it, and keep data changes in their own pull request. Data from FishBase and aqua-fish.net comes with
  licence terms, see the License section of the README.

## Style

- Follow the surrounding code: comments explain why, in plain sentences, above the code they describe.
- 4 spaces, lines up to 120 characters (see `.editorconfig`).
- Every change comes with tests, and `python -m unittest` passes before you open a pull request. CI runs the same
  command on every pull request.

## Pull requests

Branch from `master` (`feat/...`, `fix/...`, `refactor/...`), keep one topic per pull request, and describe what
changed, why, and anything a reviewer should look at.
