# Mobile App Release Process

iOS and Android ship together from one run of `release.yml`. Android specifics
are in [Android](#android).
Builds and submissions go through EAS; the App Store listing and the
App Review notes live in [`store.config.js`](./store.config.js) and are pushed
with `eas metadata:push`. This file is the runbook for shipping a build and for
getting unstuck when App Review rejects or stalls it.

## Versioning

- `version` in `app.config.ts` and `store.config.js` is the marketing version.
  Keep it on the `1.x` line; bump the **patch** number for routine releases and
  the minor for visible feature drops. Large version jumps (1.x to 2.0) and long
  gaps between submissions both draw extra scrutiny from App Review.
- Bump the patch version in both files as soon as a version is submitted for
  review. App Store Connect refuses uploads to a version once it is approved,
  and every native merge to `main` uploads a build, so a stale version fails
  the upload job in `deploy.yml` from the first merge after approval (build 41
  on 2026-09-18). Expo's guidance is the same: bump when the production build
  is submitted. `fingerprint.config.js` keeps versions out of the runtime
  fingerprint, so a bump neither forces a native build nor cuts installed
  builds off from updates.
- Build numbers auto-increment on EAS (`appVersionSource: "remote"` plus
  `autoIncrement: true` in the `production` profile). Never set them by hand.
- Submit often. A small diff against the last approved build is the cheapest
  review there is; dry-run a submission before a launch so anything new that
  trips a guideline surfaces before the date matters.

## Shipping a build

A release is two runs, one per store step, and the platforms never wait on
each other:

1. **`release.yml`** (EAS) builds iOS and Android from `main` on GitHub. iOS
   goes to App Store Connect (TestFlight). Android goes to the Play
   production track, where Google reviews it and then rolls it out, with no
   further step.
2. **Submit iOS for App Review** (`.github/workflows/submit-ios-review.yml`,
   GitHub Actions) sends the uploaded iOS build to App Review.

Main must already carry the new version (see Versioning; step 2 opens the bump
PR after each submission). Run the pre-flight below before step 1: it submits
Android to Google's review at once.

```bash
bun run release mobile                                  # step 1, from the repo root
bun run release mobile review --whats-new "…"           # step 2, once iOS has processed
```

`release mobile` fetches `main`, shows the version and commit it will build,
and asks before it starts (`--yes` skips the prompt).

Do not run `eas build` for a store build from a dev checkout. The local
fingerprint differs from the one EAS computes (dependency paths, a leftover
`ios/` or `android/` folder), and the build fails at "Configure expo-updates".
`--ref` runs the workflow from GitHub and uploads nothing from this machine.

iOS and Android run as separate jobs: each platform has its own build and
submit job, named after the platform, and a failure in one does not stop the
other. To retry only a failed submission, submit the existing build:
`eas submit -p android --profile release --id <build id>`. To rebuild only one
platform, run `bun run release mobile --platform android --ref <commit>` (or
`ios`) with the first run's commit, so both platforms ship the same source and
version. `eas workflow:view <run id>` shows that commit (`git_commit_hash` in
each build job's outputs).

Once App Store Connect has processed the iOS build, run **Submit iOS for App
Review** with `bun run release mobile review --whats-new "…"` (or from the
Actions tab), optionally with `--build <number>` (default: the newest
processed build) and `--dry-run`. After a reviewer on the
`mobile-release` environment approves the run, `scripts/submit-review.ts`:

1. pushes the listing and App Review notes (`eas metadata:push`, with the
   version set to the build's),
2. creates or reuses that App Store version, sets "What's New" and attaches
   the build,
3. submits it for review, refusing if another submission is already waiting
   or in review,
4. opens the PR that bumps the patch version (see Versioning). That PR is
   opened with `GITHUB_TOKEN`, so close and reopen it to run CI.

Run it with `dry_run` first when anything about the release is unusual; it
prints every App Store Connect call without making it. The same script runs
from a laptop after `eas login`:
`bun run scripts/submit-review.ts --whats-new "…" --dry-run`.

The workflow needs `EXPO_TOKEN`, `APP_REVIEW_EMAIL` and `APP_REVIEW_PASSWORD`
as secrets on the `mobile-release` environment (`APP_REVIEW_VIDEO_URL` is an
optional variable). The App Store Connect API key is the one EAS Submit uses,
read from EAS credentials, so it is not duplicated in GitHub.

### iOS App Review by hand

The fallback when the workflow is broken. Run `eas login` once per machine.
Copy the demo-account credentials from 1Password into `APP_REVIEW_EMAIL` and
`APP_REVIEW_PASSWORD` in the main checkout's root `.env`, which
`store.config.js` loads. Without them the push blanks the sign-in App Review
uses. Recordings go in the version's App Review attachment, not the notes:
the notes are near the 4,000-character limit.

```bash
cd apps/mobile
eas metadata:push   # from the main checkout
# In App Store Connect, attach the processed build to the version and press
# "Submit for Review".
```

Most first-submission rejections in this category are one of these.

### Pre-flight

- [ ] Demo account signs in with email, has **no two-factor prompt**, and lands
      in an organization on Pro with a workspace that already has agent
      sessions. Reviewers will not install the desktop app.
- [ ] Review notes in `store.config.js` still describe the current screens
      (the headings in that file map to the guidelines reviewers check:
      payments, Sign in with Apple, account deletion, on-device code execution,
      permissions).
- [ ] On iOS, no button, link, or copy points at a web page where a plan can
      be bought, or says how to upgrade (guideline 3.1.1), on any storefront.
      Our Nov 6, 2026 reply to App Review promised this. Build 165 (1.2.5)
      linked on the US storefront, which 3.1.1(a) allows, and was rejected
      under 3.1.1 twice in Dec 2026. On Android
      (Google Play Payments: we sell nothing in-app), a
      paid organization gets a "Manage Plan" link and a Free one gets plain,
      non-tappable "Upgrade to Pro at <host>" text. Billing URLs live only in
      `lib/web-links.ts` and `lib/upgrade/checkout`, read only by `useUpgrade`,
      which decides through `billingAccess`; `no-purchase-links.test.ts`
      enforces it.
      Reviewers sign in with Sign in with Apple as a new free account every
      time, so they always see the paywall.
- [ ] Every `UIBackgroundModes` entry has a feature the reviewer can reach
      (2.5.4). App Review accepted the voice-mode recording with 1.2.2, so the
      notes no longer mention one. Attachments do not carry over to a new
      version: attach a new recording only when a background mode changes.
- [ ] The review notes are 4,000 characters or fewer (App Store Connect
      rejects longer notes; `store.config.test.ts` enforces it).
- [ ] Sign in with Apple is present on the sign-in screen whenever any other
      third-party sign-in is (4.8).
- [ ] Account deletion works from Settings without leaving the app (5.1.1 v).
- [ ] Every permission string in `app.config.ts` says what the feature does
      with the data, and the app works when the permission is denied.
- [ ] Nothing new downloads or executes user or project code on the device
      (2.5.2). The app renders streamed data and sends input to a remote
      session; keep it that way in both behavior and wording.
- [ ] Screenshots and description match the build (no features that are behind
      a flag or not in this build).

## Shipping an update

JS-only changes reach installed builds over the air; anything that changes the
native layer needs a build. The `fingerprint` job in `.eas/workflows/` decides
which. Every publish is signed with `UPDATES_SIGNING_KEY` (an EAS file secret)
against `certs/certificate.pem`, and builds carrying that certificate reject
unsigned updates — so every publish and every rollback needs the key.

Channels: `preview` for internal builds, `production` for the store build.
`e2e-test` deliberately has none.

| Change | Lane |
|---|---|
| JS merged to main, under the `deploy.yml` trigger paths | `deploy.yml` publishes to `preview` and `production` |
| Native merged to main | `deploy.yml` builds both platforms, uploads to App Store Connect and to the Play internal track as a draft |
| Store release | `release.yml`, run by hand, builds both platforms, uploads to App Store Connect and submits to Play production |
| iOS App Review | `submit-ios-review.yml` (GitHub Actions, run by hand, with approval) attaches an uploaded build to its App Store version and submits it |
| JS on a pull request | `pr-preview.yml` publishes to a branch named after the git branch and comments a QR code, when a development build matches the fingerprint |
| Native on a pull request | Add the `mobile-build` label; `build-pr.yml` builds a development client |

### Production

Every merge to main that touches the app or a package it imports (the
`deploy.yml` trigger paths) publishes to everyone on the production channel,
TestFlight, App Store and Play alike — one channel. A new workspace
dependency of the app goes in those paths, or its fixes never publish. Installed builds have to track
main: the API and host-service move with every merge, and a build left on old
JS meets them without the client half of each change. The runtime version
keeps an update off any binary whose native layer it does not match.

No staged rollout: a small team with few users learns more from a fast rollback
than a slow ramp. `update-production.yml` (manual, with approval) republishes
outside a merge.

```bash
# Back out. Republishes the previous update to everyone, including users who
# already took the bad one.
eas update:rollback --private-key-path ~/.superset/keys/mobile-updates/private-key.pem
```

An update that migrates persisted state is not rollback-safe; fix forward.

The private key lives in 1Password and nowhere in this repository. EAS holds a
copy it will never show you, so 1Password is the only backup.

Publish only from EAS, never `eas update` from a laptop: the workflows hold the
signing key and the Sentry token. A
build accepts an update only when the update's runtime version equals the
fingerprint computed when the binary was built, and an outdated eas-cli
computes a different one — `cli.version` in `eas.json` sets the floor. The
rollback commands above are safe: they republish existing update groups on the
server and compute nothing.

Signed publishing needs the EAS Production plan or above; on a lower plan the
publish is rejected at its final step, after the bundle has already uploaded.

A build carries the certificate only when `MOBILE_SIGNED_UPDATES=1` is in its
EAS environment, which is `preview` and `production`. Development builds and
anything built on a laptop have no certificate, so `expo start` serves them
without the key; a build that embeds the certificate would refuse Metro until
`--private-key-path` is passed. `app.config.ts` refuses to build a preview or
production binary without the variable, so deleting it breaks the build
instead of shipping an unsigned store app.

### Retiring old builds

`GET /api/mobile/version` (`apps/api/src/app/api/mobile/version/route.ts`)
carries `MINIMUM_MOBILE_VERSION`; a build below it shows a full-screen
"Update Required" with an App Store button and nothing else. Raise it only
once the replacement build is live in the store, or that build is bricked.
The check fails open: no answer from the server, no gate.

## Android

Same EAS project and `production` build profile as iOS. Store releases use the
`release` submit profile.

### Versioning

- `version` in `app.config.ts` is the Android `versionName` too. Bump it with
  iOS; Play does not care about the number, only users see it.
- `versionCode` is the Android build number, and it works like iOS's: EAS keeps
  it server-side (`appVersionSource: "remote"`) and the `production` profile
  raises it on every build (`autoIncrement: true`). Never set it by hand or in
  `app.config.ts`; EAS writes it into the build. Read it with
  `eas build:version:get -p android --profile production`.
- Play rejects an upload whose `versionCode` is not higher than every code it
  has seen on any track, and a code is spent even if the build is never
  uploaded. A `--local` production build raises the remote counter too, so
  gaps are normal. If a build was ever uploaded with a code EAS does not know
  (a hand-built `.aab`), move EAS past it with `eas build:version:set -p android`.
- The fingerprint ignores versions (`fingerprint.config.js`), so a version bump
  does not need a new binary on Android either.

### Shipping a build

`release.yml` ships Android with iOS (see Shipping a build above), with the
`release` submit profile: Play production track, release status completed.
The Google service account key in EAS credentials does the upload.

`deploy.yml` builds on every merge to main only when no build matches the
fingerprint, and sends that build to the internal track as a draft. A version
bump alone does not change the fingerprint, so it never builds a new store
version: use `release.yml` for that. `deploy.yml` also publishes each merge's
JS to Android as an OTA update, as it does for iOS.

### Checking a release build without publishing

```bash
cd apps/mobile
eas build -p android --profile production --local --output /tmp/superset.aab
bundletool build-apks --bundle=/tmp/superset.aab --output=/tmp/superset.apks \
  --mode=universal   # signs with the debug key; fine for an emulator
unzip -p /tmp/superset.apks universal.apk > /tmp/superset.apk
adb install -r /tmp/superset.apk
```

`--local` needs JDK 17 and the Android SDK, and pulls the `production` EAS
environment and the upload keystore. It submits nothing, but it spends a
`versionCode`. The installed app talks to production. Check
`adb shell pm get-app-links com.paradev.mobile` for the App Links hosts.

- R8 runs in full mode in release builds only. A keep rule it ignores shows up
  at run time, not at build time: look for `NoSuchMethodException` or
  `ClassNotFoundException` in `adb logcat` after you open each screen. Add
  rules with `extraProguardRules` in the `expo-build-properties` entry.
- bundletool signs the APK with the debug key, so Google sign-in falls back to
  the browser and the App Links do not verify against `assetlinks.json`.

## When the build is rejected

Work the list top to bottom; each step costs minutes and they compound.

1. **Resubmit, don't argue in the thread.** Fix what is fixable, then reply to
   the rejection *and* upload a new build under the same version. Put a screen
   recording in the reply that walks the reviewer to the exact screen and shows
   the change. A reply without a recording is routinely ignored; a fresh build
   gets a fresh reviewer.
2. **If the rejection is wrong** (the reviewer could not find a permission that
   is plainly there, asked for Sign in with Apple that already exists, etc.)
   do the same thing: reply with a recording of the feature working, cite the
   guideline section, and resubmit. For a metadata-only rejection, fix the
   metadata and resubmit the same build; upload a new build only when the
   binary changes. Do not remove working features to satisfy a misread.
3. **Ask for a call.** In the rejection thread (Resolution Center) request a
   phone call with App Review. They prefer approving the build over scheduling
   the call, and you end up with a named contact either way.
4. **Call Apple Developer Support** and ask for App Review escalation. Say the
   release is blocked and the fix is business-critical. Escalate until someone
   says they will contact the review team, then call again if nothing has
   moved in a few hours. There is no limit on calls per day.
5. **Appeal to the App Review Board** if the rejection stands on a guideline
   you are confident does not apply. Appeals take days; keep steps 1 to 4 going
   in parallel.

### Guideline 4.3(a), "Spam" (similar binary, metadata, or concept)

This is the rejection we got on the first 1.0 submission (build 13, Aug 2026).
It means the reviewer pattern-matched us against the pile of "remote control
for Claude Code / Codex" apps in the category; it says nothing about the
build's quality and it is not resolved by resubmitting the same metadata.

1. Reply in the submission's message thread before resubmitting, and make the
   reply about *identity*, not features: Paradev is our own product, the
   mobile app is its official client, the source is public in this repository
   (`apps/mobile`), the bundle id is our domain, and the app only works with
   Paradev accounts and hosts. Link the GitHub repository, the desktop app
   download, and a screen recording that shows the desktop app and the phone
   app driving the same session.
2. Make the product page say the same thing. Title keeps the brand; the
   subtitle and the first sentence of the description should name Paradev as
   the product the app pairs with, not a generic "run AI agents from
   anywhere". Generic metadata is what the reviewer matched on.
3. Ask for a call in the same thread. 4.3(a) is a judgment call, and the
   person who calls can clear it on the spot once they see the desktop app.
4. Resubmit only after 1 and 2 are done, so the next reviewer reads the
   explanation alongside the new metadata.

## When the build is stuck in review

"Waiting for Review" or "In Review" with no verdict after 48 hours:

1. File an [expedited review request](https://developer.apple.com/contact/app-store/?topic=expedite).
   Low odds on its own, but support will ask whether you did.
2. Call Developer Support (step 4 above) and ask them to check on the
   submission. Repeat daily.
3. Do **not** cancel and resubmit a build that is merely slow; that puts it at
   the back of the queue. Cancel and resubmit only when you have an actual
   change to ship.
4. Email `devescalations@apple.com` (with the submission ID in the first line)
   if a week has passed with no response from the phone route.

## What to avoid

- Removing a feature to "get past" a reviewer, then re-adding it the next
  release. It works once and then the app is flagged.
- Replying to a rejection with a paragraph of justification and no build or
  recording.
- Bumping the major version or going months between submissions right before
  a launch.
- Any copy that reads as "build and run apps on your phone". Paradev Mobile
  operates agents that run elsewhere; the wording in `store.config.js` and in
  the app should always say so.
