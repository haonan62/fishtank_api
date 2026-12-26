# Backlog

Things to come back to after going live, newest thinking first. Nothing here blocks the launch.

## Accounts

- **Switch the live site to Auth0.** Logging in at an OpenID Connect provider is built and off until its settings are there,
  see `deploy/auth0/`. It is also the answer to forgotten passwords: accounts made in Fishtank have no email address and there
  is no reset. Do it before real users sign up, their accounts would have to be linked one by one. What is left:
  - An application for the live address, its settings on the server.
  - Our own Google client id and secret, and an email provider for password resets, both in Auth0.
  - Link the live admin with `link-login`, give them the role in Auth0, and update the dates on the privacy page and terms.
  - Once it runs well: remove passwords, `create-admin`, `set-role` and role editing in the admin users page.
- **Remove the Auth0 account with the Fishtank account.** It stays today, the account and privacy pages say so.
- **Api clients with a provider.** Scripts cannot log in with a password then. Accept the provider's access tokens, checked for
  signature, issuer, audience and expiry. The phone apps need this too.
- **Keycloak is the way out** if Auth0's free plan changes. A tested realm is in `deploy/keycloak/`, Fishtank itself was not
  run against it yet. It needs a server with 2 GB or more, it does not fit next to Fishtank on 1 GB (tried 2026-12-26).

## Mobile apps

The web ui installs as an app and browses the catalogue offline. Next, iOS and Android apps built with Capacitor,
the same React ui in a native shell, so one codebase serves the web and both stores. If Apple refuses it as a repackaged
website (App Store guideline 4.2), React Native (Expo) is the fallback, it reuses `src/api/` and `src/lib/`.

- **Needs on the Mac:** Xcode (not only the command line tools), Android Studio, Node 22 or newer for Capacitor 8.
  Store accounts: Apple about $99 a year, Google Play $25 once. New personal Play accounts run a closed test first.
- **Before the shell:** a configurable api address (the app is not served by Flask), share links built from the site's
  public address instead of `window.location.origin`, and login with the bearer token the api already has,
  kept in the phone's secure storage, since cookies do not work well inside an app.
- **The shell:** `ios/` and `android/` projects under `frontend/`; the native share sheet, haptics, safe areas, and
  shared tank links that open the app (universal links / app links). The admin portal stays on the web.
- **To pass review, it does more than the website:** offline catalogue (done), native sharing, links into the app.
  Offline tanks would need the compatibility rules ported from `fishtank/simulation/` to TypeScript.
- **Store listing:** icons and splash screens, screenshots, Apple's privacy labels and Google's data safety form,
  and the privacy page updated. The apps stay free, without ads or purchases, for the non-commercial picture licences.
- **Logging in:** the app logs in through the system browser (authorization code with PKCE). Offering Google
  login in the iOS app likely means offering Sign in with Apple too (guideline 4.8), Auth0 can offer it.

## Catalogue

- **Get catalogue updates to the live site.** Changes to `data/fish.db` only reach a database created after them,
  so fixes and new pictures need a way to reach a database that already exists.
- **Check for broken pictures.** Every picture is linked from another site, a scheduled check would find the dead ones.
- **Fish without a picture.** 120 fish have none and still show by default. Sort them last, or hide them until an admin
  adds a photo (the admin fish list has a "Without a photo" filter).

## Running it

- **Load test the catalogue.** One process answers 8 clients asking for the catalogue at once in about 1.6 s each,
  because its 650 KB of json is compressed again on every request. Keeping the compressed answer should help.
- **Copy backups off the server.** Weekly backups stay on the same disk as the database, so they protect from mistakes
  and damage to the file, not from losing the server.

## Sharing

- **Link previews.** Every page has the same title and description, so shared tank links look the same in chat apps.
