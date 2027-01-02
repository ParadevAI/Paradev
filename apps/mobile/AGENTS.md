# Paradev Mobile App

## Project Structure

Guidelines for organizing the Paradev mobile app mostly follow repo's patterns,
with some caveats:

### Keep in app/
1. Any routing related logic i.e. redirects, route guards, etc.

### Move to screens/
1. Any React component logic like providers, hooks, rendering screens etc.
2. Mirror `app/` directory structure exactly, and then import the component in the matching app/ directory

## Examples

### Route with UI (Re-export Pattern)
```tsx
// app/(authenticated)/demo.tsx
import { DemoScreen } from "@/screens/(authenticated)/demo";
export default DemoScreen

// screens/(authenticated)/demo/DemoScreen.tsx
export function DemoScreen() {
  return <ScrollView>...</ScrollView>;
}

// screens/(authenticated)/demo/index.ts
export { DemoScreen } from "./DemoScreen";
```

### Redirect-Only Route (Stays in app/)
```tsx
// app/index.tsx
import { Redirect } from "expo-router";
import { useSession } from "@/lib/auth/client";

export default function Index() {
  const { data: session } = useSession();
  if (!session) return <Redirect href="/(auth)/sign-in" />;
  return <Redirect href="/(authenticated)" />;
}
```

### Navigation Layout (Stays in app/)
```tsx
// app/(authenticated)/_layout.tsx
import { Stack } from "expo-router";
import { PromptInputProvider } from "@/components/ai-elements/prompt-input";

export default function AuthenticatedLayout() {
  return (
    <PromptInputProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </PromptInputProvider>
  );
}
```

### Key Principle

**Separation of concerns**: `app/` owns routing/navigation, `screens/` owns UI/business logic.

## Conventions

- **Native on every platform, React Native as the fallback.** iOS ships; Android and web build
  from the same code. Every platform-specific API sits behind a typed contract, picked by Metro's
  platform extensions, never by `Platform.OS` checks in screens. For each piece, use the first
  of these that fits:
  1. An `@expo/ui` universal component (`@expo/ui`) or community drop-in (`@expo/ui/community/menu`,
     `/bottom-sheet`, `/picker` ...): SwiftUI on iOS, Jetpack Compose on Android, DOM on web, one
     import. Example: `ShareAccess/components/ValueMenu/ValueMenu.android.tsx` uses `MenuView`.
  2. Per-platform files behind one contract:
     - `X.types.ts` is the contract: props, handle and function types, with no SF Symbol names or
       other platform words in what callers pass. Screens import only the folder's `index.ts`.
     - `X.ios.tsx`: an Expo module in `modules/<name>/ios`, `@expo/ui/swift-ui`, or an iOS-only
       Expo package. It is the only file that may import those.
     - `X.android.tsx`: `@expo/ui/jetpack-compose` or a module's `android/` code. For a module that
       has both, add `"android"` to `expo-module.config.json` and name the binding `X.native.tsx`.
     - `X.web.tsx`: where the browser has a better control than plain RN (a file input, CSS
       `backdrop-filter`, the browser's WebRTC or session cookie).
  3. `X.tsx`, the React Native fallback. Web, `bun test` and any platform without its own file
     resolve it, so it must work: never a no-op behind something the user taps. A capability that
     does not exist there (Live Activities, native sign-in) may be a no-op.
  Every implementation annotates its exports with the contract type, so `tsc` checks each file
  against the same shape. Examples: `modules/composer/src` (SwiftUI on iOS, RN composer as `.tsx`),
  `modules/attachments-sheet` (native sheet, Compose sheet, browser file chooser),
  `modules/alert-prompt`, `sign-in/utils/signInWithGoogle` (`.android.ts` on
  `modules/google-credential`, browser flow everywhere else).
- **Bottom sheets are expo-router `formSheet` routes** — `...sheetHeaderOptions` gives the native
  title and ✕ on iOS and a JS drag handle and title on Android, where a form sheet draws no native
  bar (so `Stack.SearchBar` and SF Symbol `Stack.Toolbar` buttons do not show there). The body is
  RN + uniwind (never `@expo/ui` SwiftUI content, which can't be themed to match ours), and the
  list stays the screen's only layout child or it cold-mounts at zero height. Copy
  `PullRequestsSheet` and its route entry.
- **Hermes ships a partial `Intl`.** `lib/intl-polyfills` lists what is missing and what is
  polyfilled. A `@superset/i18n/format` helper that reaches for an API outside that list throws, and
  the throw replaces the screen with the error fallback. Add the polyfill, its
  per-locale data, and a case in the polyfill test. Android's Hermes also lacks `zh-CN`/`zh-TW` in
  `NumberFormat`/`DateTimeFormat` and formats them as `en-US`; `scriptSubtagFallback.android.ts`
  passes the script-qualified tag instead.
- **Render errors stay on their screen.** `unstable_screenErrorBoundary`
  in `app/(authenticated)/_layout.tsx` covers every route below it; the `ErrorBoundary` export in
  `app/_layout.tsx` covers layouts, providers and signed-out screens. A new route needs nothing.
- **Pending and failed are not answers.** A query with no data yet has not said "offline" or
  "empty". Keep loading while it is pending and say you could not check when it failed; Home once
  painted "is offline" on every cold start because presence defaulted to `false`.
- **Verifying in the real app:** on a machine with Xcode, `.agents/skills/mobile-sim-verification/SKILL.md`.
  On Android, `apps/mobile/scripts/android-dev.sh` and `.agents/skills/mobile-android-verification/SKILL.md`.
  On a cloud sandbox (no local Xcode/simulator), run `apps/mobile/scripts/eas-dev.sh`; see
  `.agents/skills/mobile-eas-dev/SKILL.md`. The script encodes what was found getting the app running
  on an EAS simulator from a sandbox (2026-10-09), so nobody has to rediscover it:
  - **Builds are matched by fingerprint, not rebuilt per sandbox.** The script installs the finished
    `development-simulator` build whose native fingerprint matches this checkout and builds one only
    when none exists: the first time, or after a *native* change (new native module, Info.plist,
    entitlements, native config). JS/TS changes ship through Metro against the same installed build.
  - **The runtime version must come out the same here and on EAS,** or the build fails at "Configure
    expo-updates". It is a fingerprint of the install and the app config, so `eas.json` pins bun and
    marks every profile with `MOBILE_EAS_BUILD` (which makes `app.config.ts` skip the root `.env`),
    and the script removes `EXPO_PUBLIC_*` from the build and fingerprint commands: a sandbox already
    has the dev values in its shell.
  - **The simulator reaches this machine only through local egress,** and the egress client can only
    start once the session exists. The app's first load therefore always fails; the script loads it
    again through the dev-client URL when the tunnel is up, and retries until the Metro log shows a
    new `iOS Bundled` line. A port the app calls must be passed as `--egress-allow`; the script
    reads `$API_PORT` from `.env` rather than assuming a fixed port.
  - **An egress client serves only the session it started with.** It reads `.env.eas-simulator` once,
    so after a new session a running client still tunnels to the old one and the app shows "Could
    not connect to the server". `--new` replaces the client; never start a session by hand.
  - **Reload with `eas-dev.sh --reload`, not `agent-device open Paradev`.** A plain launch has no
    Metro URL and fails; only
    `superset://expo-development-client/?url=...&disableAutoLaunch=1&disableFab=1` loads the app
    without the dev menu and its gear button.
  - **The "slide to type" keyboard intro** covers the screen the first time a keyboard opens.
    `simctl` is out of reach, so the script opens the keyboard once in Settings and presses Continue.
  - **SwiftUI menu items (`@expo/ui` `Menu`) are not in `agent-device snapshot`.** Tap them by
    coordinate from a screenshot. This is a limit of the tool.
  - **Native Sentry starts only when `EXPO_PUBLIC_SENTRY_DSN_MOBILE` is set.** Native init without a
    DSN crashes the app at launch with a bare SIGSEGV before any JS runs, and the EAS `development`
    environment has no DSN.
  - **Call `agent-device` directly.** Through `eas simulator:exec npx agent-device` each command
    takes about 25 s on a sandbox; installed globally it takes about 1 s.
- **Iterating on a native module?** Build its own pod scheme (`-scheme Composer`), not the app —
  the difference between ~6s and minutes.
