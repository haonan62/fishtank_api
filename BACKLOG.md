# Backlog

Things to come back to after going live, newest thinking first. Nothing here blocks the launch.

## Accounts

- **Remove the old password login.** The live site logs in with Google through Auth0 since 2026-12-26, see `deploy/auth0/`.
  Once that has run well: remove passwords, `create-admin`, `set-role` and role editing in the admin users page,
  or keep them for running Fishtank without a provider.
- **Logins with an email address.** Off on the live site until Auth0 has an email provider for password resets.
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

- **Check for broken pictures.** Every picture is linked from another site, a scheduled check would find the dead ones.
- **Fish without a picture.** 120 fish have none and still show by default. Sort them last, or hide them until an admin
  adds a photo (the admin fish list has a "Without a photo" filter).

## Running it

- **Tell someone when backups stop.** Each weekly backup is copied off the server, see `deploy/backup/`, but a failure only
  shows on the server, and the copies are gone after about five weeks.

## Sharing

- **Link previews.** Every page has the same title and description, so shared tank links look the same in chat apps.
- **Found by search engines.** A sitemap, and a title and description for each fish page.
- **A domain name** of its own instead of the sslip.io address, about $10 to 15 a year.

## Ideas

- **New tank guide.** Walk beginners through cycling, built on the tank diary.
- **"Why not this fish?"** Pick any fish and see what conflicts with the tank, and what would fix it.
- **Filter and equipment.** Stocking advice that knows the filter's flow, and a heater size.
- **Plants, shrimp and snails.** The biggest one, it needs a data source first.
- **Water changes on a schedule.** Remind people when one is due, from the tank diary.
