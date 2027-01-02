# Patched dependencies

Applied by bun at install time via `patchedDependencies` in the root
`package.json`. **Keys are pinned to exact versions** — bumping a patched
package makes its patch stop matching, and the fix silently disappears while
everything still builds. Every patch listed here must have a CI guard test
that fails when its markers vanish from the installed package.

## metro (`metro@<version>.patch`)

**Why:** `apps/mobile` runs worklets Bundle Mode (`react-native-streamdown`, see
`apps/mobile/babel.config.js`). Its Babel plugin writes each worklet to
`node_modules/react-native-worklets/.worklets/<hash>.js` *during* the transform
pass — after Metro has crawled the filesystem — so a one-shot bundle can't hash
files that didn't exist at crawl time and dies with `Failed to get the SHA-1`.
The dev server survives on re-crawls; `expo export` and every EAS build fail
100% of the time from a clean install, which is what errored the first two
production builds (2026-08-13). Upgrading worklets does not fix it — 0.11.4
fails identically.

**What it changes** (`src/node-haste/DependencyGraph.js`): `getOrComputeSha1`
returns a synthetic hash for any path under `react-native-worklets/.worklets`
instead of consulting the file map. Taken verbatim from upstream —
[`bundleMode/patches/patch-package/metro`](https://github.com/software-mansion/react-native-reanimated/tree/main/packages/react-native-worklets/bundleMode/patches)
— and documented as the recommended fix in the [Bundle Mode setup
guide](https://docs.swmansion.com/react-native-worklets/docs/bundleMode/setup/).
Temporary until the change lands in Metro.

**Guard test:** `apps/mobile/metro-worklets-patch.test.ts`. It checks every
metro in `bun.lock`, not only the top-level one: `@expo/metro` pins its own
exact metro, and that nested copy is the one `expo export` bundles with.

**Regenerating after a version bump** (~5 min): upstream keeps one patch per
Metro version. Find yours with `bun why metro --top`, then:

```bash
bun patch metro
curl -L "https://github.com/software-mansion/react-native-reanimated/raw/main/packages/react-native-worklets/bundleMode/patches/patch-package/metro/metro%2B<version>.patch" | git apply
bun patch --commit 'node_modules/metro'
bun test apps/mobile/metro-worklets-patch.test.ts
```

If upstream has no patch for the new Metro yet, the previous version's patch
usually still applies — the touched function is stable. Verify with a cold
bundle: delete `node_modules/react-native-worklets/.worklets/*.js`, then
`npx expo export --platform ios --clear` from `apps/mobile`.

Worklets also publishes a `metro-runtime` patch that extends Fast Refresh to
worklet runtimes. Not applied here — it's dev-only ergonomics, not a build fix.

## @xterm/addon-webgl (`@xterm%2Faddon-webgl@<version>.patch`)

**Why:** SUPER-1793 / PR #6352. Truecolor-heavy TUI output (e.g. Claude Code's
animated shimmer) mints a new glyph-atlas entry per distinct RGB color. The
addon's intended `FORCED_MAX_TEXTURE_SIZE = 4096` clamp is dead code, so atlas
pages merge-double toward `gl.MAX_TEXTURE_SIZE` (16384² = 1 GiB of RGBA per
page) and orphaned page canvases only free on lazy GC. Measured: GPU process
grew to ~11 GB in 90 s; with the patch it plateaus at ~2 GB (video evidence on
the PR).

**What it changes** (in `lib/addon-webgl.js`, `lib/addon-webgl.mjs`, and the
matching `src/` files for readability — bundles are what run):

1. `GlyphRenderer`: `TextureAtlas.maxTextureSize = Math.min(4096, gl.MAX_TEXTURE_SIZE)`.
2. `WebglRenderer`: same clamp on `_deviceMaxTextureSize` (feeds the
   oversized-glyph overflow page allocation in `TextureAtlas`).
3. `TextureAtlas`: zero `canvas.width/height` for merged-away and evicted
   pages so backing stores free immediately instead of waiting for GC.

An app-side safety net lives in
`apps/desktop/src/renderer/lib/terminal/terminal-addons.ts` (atlas reset after
32 page-add events) and works without the patch, but the patch is what keeps
worst-case pages at 64 MiB instead of 1 GiB.

**Guard test:**
`apps/desktop/src/webgl-atlas-patch.test.ts` asserts the
patch markers in the installed bundles. If it fails after a version bump,
regenerate the patch — don't delete the test.

**Regenerating after a version bump:** follow the xterm procedure below; the
addon builds from the same upstream commit.

Before regenerating, check whether the new version made the patch obsolete:
upstream already absorbed the render-loop page-count clamp and `_evictAllPages`
from the SUPER-1793 report into 0.20.0-beta.297, and hunks 1–3 are candidates
for upstreaming. If upstream ships them, delete the patch, the
`patchedDependencies` entry, and update (not delete) the guard test.

## @xterm/xterm (`@xterm%2Fxterm@<version>.patch`)

**Why:** SUPER-2120 / DESKTOP-12J. `Terminal.resize()` drains the write queue
through `WriteBuffer.flushSync()`, which ignores the promise an async parser
handler returns and then re-enters the parser without the continuation token
it needs. `@xterm/addon-image` decodes inline images asynchronously (any program that
draws sixel, iTerm or kitty graphics), so a re-fit
landing mid-decode put the parser in its FAIL state: every later write throws,
the pane never renders again while the program keeps running, and only
recreating the pane recovers. `flushSync` also drained from index 0 regardless
of `_bufferOffset`, re-parsing chunks a sliced `_innerWrite` had already
applied — duplicated output on a resize during heavy output.

**What it changes** (`lib/xterm.js`, `lib/xterm.mjs`, rebuilt from upstream
source with the `src/` files in this patch; those files are what the bundles
were built from):

1. `flushSync` returns early while a chunk is paused in an async handler
   (`_asyncPending`), drains from `_bufferOffset` instead of index 0, and when a
   chunk it applies returns a promise, hands the queue to the same continuation
   `_innerWrite` uses instead of dropping the promise.
2. That continuation lives in a new `_resumeAfterAsync`, which also cancels a
   scheduled write loop so it cannot touch the paused chunk before the handler
   settles.
3. `RenderDebouncer` (DESKTOP-27 / DESKTOP-CS; also `src/browser/RenderDebouncer.ts`):
   `dispose()` cancelled the pending frame but left the viewport and decoration
   refresh callbacks queued for it, and `refresh()` or `addRefreshCallback()` on
   the disposed debouncer re-armed a frame that ran them against the renderer
   slot `dispose()` had already emptied — "Cannot read properties of undefined
   (reading 'dimensions')" from requestAnimationFrame. `Terminal.dispose()`
   does this to itself: it disposes the core before the addons, and
   `@xterm/addon-ligatures` deregisters its character joiner on dispose, which
   xterm answers with a full `refresh()`. The debouncer now records disposal,
   drops the queued callbacks, ignores refresh and callback requests, and stops
   running callbacks once one of them disposes the terminal. Still present on
   upstream master.

4. `CompositionHelper` (also `src/browser/input/CompositionHelper.ts`): IME
   preedit text uses the terminal renderer's cell width and Unicode service,
   instead of the browser's font advance. Some Nerd Font Mono CJK glyphs have
   a one-cell advance but draw across two cells, so the old clipped overlay
   showed only half a syllable. Each Unicode cell now gets an explicit width;
   combining characters stay together and an isolated left-to-right run keeps
   the existing right-edge scrolling behavior. Backported from
   [xterm.js #6162](https://github.com/xtermjs/xterm.js/pull/6162), production
   commit `86fe1ee9f94a6d92a35538191d38d39c7b0c5395` (not yet released).
   The readable source matches upstream; both shipped bundles carry the same
   helper and Unicode-service injection. Existing buffer/disposal bundle code
   is preserved. No font substitution or dependency upgrade is involved.

5. `Emitter` (also `src/common/Event.ts`): since 6.1.0-beta.304, `fire()`
   iterates the listener array in place, and `dispose()` truncated that same
   array with `length = 0`. A listener that disposes its own emitter (a
   terminal disposed from a render callback) then crashed the loop with
   "undefined is not an object (evaluating 't[i].fn')". `dispose()` now
   replaces the array. Still present on upstream master; the render-debouncer
   guard test reproduces it.

6. `IModes.mouseEncoding` (also `src/browser/public/Terminal.ts` and
   `typings/xterm.d.ts`): `terminal.modes` reports the active mouse encoding
   (`'default' | 'sgr' | 'sgr-pixels'`), so `@xterm/addon-serialize` can
   restore it. Backported from
   [xterm.js #6174](https://github.com/xtermjs/xterm.js/pull/6174), commit
   `793883591` (open, not yet released). See the addon-serialize section below.

**IME removal condition:** Follow-up: [Superset #7490](https://github.com/superset-sh/superset/issues/7490). Track [upstream fix #6162](https://github.com/xtermjs/xterm.js/pull/6162)
and [upstream issue #6161](https://github.com/xtermjs/xterm.js/issues/6161).
An upstream merge alone is not enough: wait for a published xterm version
containing the fix and upgrade Superset's pinned dependency to that version.
Then regenerate this patch, removing only the `CompositionHelper` source and
both runtime-bundle IME hunks (including their Unicode-service import/injection).
Keep the independent `WriteBuffer` and `RenderDebouncer` fixes until each is
also supplied upstream. Keep the behavioral IME tests and rerun the D2Coding
before/after case against the upgraded package; do not drop coverage just
because the implementation moved upstream.

**IME evidence:** [PR #7488 actual-bundle before/after verification](https://app.superset.sh/page/pr-7488-verified-actual-xterm-bundles-before-and-a-nqp4nv).
The parent commit's patched xterm bundles and this PR's shipped bundles were
compared in the real desktop app. The input uses CDP IME events, not a physical
keyboard/input-method session.

**Guard tests:** `apps/desktop/src/xterm-flushsync-patch.test.ts` asserts the
hunk 1–2 markers in both bundles and reproduces the failure against the real
build: an image chunk plus a text chunk, then `resize()`, must not throw and
must render both once the handler settles.
`apps/desktop/src/xterm-render-debouncer-patch.test.ts` does the same for
hunk 3: markers, then a real terminal opened under happy-dom with a
joiner-holding addon, disposed with a viewport sync queued — no frame may be
scheduled and nothing may throw.

`apps/desktop/src/xterm-ime-patch.test.ts` exercises composition events against
both installed bundles: CJK cell widths, combining and supplementary characters,
right-edge constraints, font resizing, clearing preedit, and committing once.

Before regenerating, check whether upstream has absorbed any hunk:
`WriteBuffer.flushSync` for `_asyncPending` or an equivalent guard,
`RenderDebouncer.dispose` for a disposed flag or callback clearing,
`CompositionHelper` for Unicode-aware cell layout, and `Emitter.dispose` for
replacing rather than truncating its listeners. Drop whichever hunks upstream
carries, and delete the patch, the `patchedDependencies` entry, and the tests
only once all are gone.

**Regenerating after a version bump** (~15 min). The bundles are rebuilt from
upstream source with the readable `src/` changes applied, never hand-edited:
a minified bundle renames identifiers and module ids on every build.

```bash
# 1. The npm package.json carries the source commit ("commit": "<sha>").
git clone https://github.com/xtermjs/xterm.js && cd xterm.js
git checkout <sha> && npm ci
# Stamp the version so the bundle matches npm byte for byte, then confirm it:
#   src/common/Version.ts -> export const XTERM_VERSION = '<new-version>';
npm run package          # lib/xterm.js (webpack), lib/xterm.mjs and addon .mjs (esbuild)
(cd addons/addon-webgl && npx webpack)   # lib/addon-webgl.js
# Compare lib/*.js and lib/*.mjs with the published package: they must be
# identical before any change is applied.

# 2. Apply the src/ hunks from the current patch files, rebuild, run upstream tests:
npm run package && (cd addons/addon-webgl && npx webpack)
npx mocha out/common/Event.test.js out/common/input/WriteBuffer.test.js out/browser/input/CompositionHelper.test.js

# 3. From the Superset repo, copy the rebuilt bundles and changed src/ files into the bun patch:
XTERM=$PWD && cd <superset>
bun patch @xterm/xterm@<new-version>
cp "$XTERM"/lib/xterm.js "$XTERM"/lib/xterm.mjs node_modules/@xterm/xterm/lib/
cp "$XTERM"/<changed src files> node_modules/@xterm/xterm/src/...
bun patch --commit 'node_modules/@xterm/xterm'
bun patch @xterm/addon-webgl@<new-version>
cp "$XTERM"/addons/addon-webgl/lib/addon-webgl.{js,mjs} node_modules/@xterm/addon-webgl/lib/
cp "$XTERM"/addons/addon-webgl/<changed src files> node_modules/@xterm/addon-webgl/src/...
bun patch --commit 'node_modules/@xterm/addon-webgl'
bun patch @xterm/addon-serialize@<new-version>
(cd "$XTERM"/addons/addon-serialize && npx webpack)   # lib/addon-serialize.js
cp "$XTERM"/addons/addon-serialize/lib/addon-serialize.{js,mjs} node_modules/@xterm/addon-serialize/lib/
cp "$XTERM"/addons/addon-serialize/src/SerializeAddon.ts node_modules/@xterm/addon-serialize/src/
bun patch --commit 'node_modules/@xterm/addon-serialize'
# bun patch --commit can record a .bun-tag-* file; drop that hunk from the patch.
bun test apps/desktop/src/xterm-flushsync-patch.test.ts apps/desktop/src/xterm-render-debouncer-patch.test.ts apps/desktop/src/xterm-ime-patch.test.ts apps/desktop/src/webgl-atlas-patch.test.ts apps/desktop/src/xterm-ligatures-patch.test.ts apps/desktop/src/xterm-serialize-mouse-encoding-patch.test.ts
```

Use a real `node_modules` from `npm ci`. A symlinked one changes webpack's
module ids, and `lib/xterm.js` no longer matches npm.

`@xterm/*` is in `minimumReleaseAgeExcludes` in `bunfig.toml`, so a beta can be
taken the day it ships; this rebuild is the review. Every `@xterm/*` version
moves together (sherif), and `apps/mobile` needs
`bun run scripts/generate-terminal-html.ts`.

## @xterm/addon-serialize (`@xterm%2Faddon-serialize@<version>.patch`)

**Why:** `serialize()` restores mouse tracking (`?1000h`/`?1002h`/`?1003h`)
but not the mouse encoding (`?1006h` SGR, `?1016h` SGR-pixels). The mobile
terminal repaints a pooled session from `serialize()` when you switch tabs,
so the display came back with the default encoding. xterm emits those
reports through `onBinary`, and Codex, which arms SGR once at startup, stopped
scrolling after a tab switch until the session was reopened. Claude Code
re-arms SGR on redraw, so it hid the bug.

**What it changes** (`lib/addon-serialize.js`, `lib/addon-serialize.mjs`,
`src/SerializeAddon.ts`): the mode preamble writes `?1006h` or `?1016h` from
`terminal.modes.mouseEncoding` (xterm hunk 6). With an unpatched xterm the
field is undefined and nothing is written. Backported from
[xterm.js #6174](https://github.com/xtermjs/xterm.js/pull/6174).

**Guard test:** `apps/desktop/src/xterm-serialize-mouse-encoding-patch.test.ts`
round-trips each encoding through `serialize()` into a fresh terminal.

**Regenerating:** part of the xterm procedure above; both packages build from
the same upstream commit.

**Removing:** once a published xterm and addon-serialize carry #6174, drop
this patch, xterm hunk 6, and the `patchedDependencies` entry. Keep the guard
test.

## @xterm/addon-ligatures (`@xterm%2Faddon-ligatures@<version>.patch`)

**Why:** the package's ESM build (`lib/addon-ligatures.mjs`) imports
`node:diagnostics_channel`. Vite externalizes it for the browser, so the
renderer throws at module load and never mounts (a white screen). The CommonJS
build has no such import.

**What it changes:** `package.json` only: `module` points at
`lib/addon-ligatures.js`, and an `exports` map sends `import` and `default`
there too.

**Regenerating:** `bun patch @xterm/addon-ligatures@<new-version>`, make the
same two `package.json` edits, `bun patch --commit`, clear
`apps/desktop/node_modules/.vite`, and boot the renderer. Unit tests never load
this addon; `apps/desktop/src/xterm-ligatures-patch.test.ts` checks instead
that the entry Vite resolves has no `node:diagnostics_channel` import.

## trpc-electron (`trpc-electron@<version>.patch`)

**Why:** DESKTOP-16T / DESKTOP-K8. `createIPCHandler` attaches a
`did-start-navigation` listener to every window's webContents to abort the
subscriptions belonging to the frame that is navigating away, and reads
`frame.routingId` unconditionally. Electron types that field as
`WebFrameMain | null` — "May be `null` if accessed after the frame has either
navigated or been destroyed" — and reading *any* property of a `WebFrameMain`
whose render frame has been disposed throws `Render frame was disposed before
WebFrameMain could be accessed`. trpc-electron was written against Electron 25,
where `frame` was non-nullable, and is unmaintained (0.1.2 is the latest
release, published 2025-01-06).

A frame torn down as its navigation starts therefore throws out of
`webContents.emit` in the main process: an unhandled `fatal` in Sentry, and no
subscription is aborted for that navigation (the throw happens while building
the argument object). Verified against Electron 41.10.3 — the runtime from the
reports — that a disposed frame answers `isDestroyed() === true` without
throwing while `routingId` throws that exact message. Rare: two events in 90
days, one under a main-frame `reloadIgnoringCache()` from the app menu.

**What it changes** (`dist/main.mjs`, `dist/main.cjs`, and
`src/main/createIPCHandler.ts` for readability — bundles are what run; the
production stack traces come from `dist/main.mjs`): the
`did-start-navigation` listener skips cleanup when `frame` is null or
`frame.isDestroyed()`. There is nothing to scope the cleanup to in that case,
and those subscriptions are reaped by the existing `destroyed` handler when the
webContents goes away — which is already what happens today, minus the throw.

**Guard test:** `apps/desktop/src/trpc-electron-frame-patch.test.ts`.

**Regenerating after a version bump** (~5 min):

```bash
bun patch trpc-electron@<new-version>
# in node_modules/trpc-electron, in the did-start-navigation listener of both
# dist bundles and src/main/createIPCHandler.ts, require the frame to be
# non-null and !frame.isDestroyed() before reading frame.routingId
bun patch --commit 'node_modules/trpc-electron'
bun test apps/desktop/src/trpc-electron-frame-patch.test.ts
```

**Removing:** delete the patch, the `patchedDependencies` entry and the guard
test if trpc-electron ever ships a release that handles a missing frame, or if
the app stops depending on it.

## node-pty (`node-pty@<version>.patch`)

**Why:** DESKTOP-101 / DESKTOP-107 / DESKTOP-10J. The desktop main process
initialises the Sentry Electron SDK, whose `SentryMinidump` integration starts
Electron's `crashReporter`. On macOS that points the *task* Mach exception port
at Crashpad's handler, and macOS inherits task exception ports across
fork/exec — including into grandchildren. Superset is terminal-centric, so every
shell, coding agent, compiler and test runner a user starts is a descendant of
the app and reports its crashes to our handler, which writes a minidump into our
Crashpad database. The SDK then uploads it under our DSN as a fatal Superset
crash. Measured over seven days: 4960 of 5141 minidump events (96.5%) came from
processes that are not ours, ~700/day, each carrying an unrelated program's
memory, file paths and command line.

**What it changes** (`src/unix/spawn-helper.cc`): node-pty `posix_spawn`s a
small `spawn-helper` executable which sets up the controlling terminal and then
`execvp`s the real command — the one point that is inside the pty child and
before the user's program. The patch clears the inherited task exception ports
there. The masks are named explicitly rather than using `EXC_MASK_ALL`, which
deliberately excludes `EXC_MASK_CRASH` and would therefore compile, run, and
silently do nothing. Clearing to `MACH_PORT_NULL` does not cost the user their
own crash logs — macOS still writes its usual report to
`~/Library/Logs/DiagnosticReports`.

The boundary is process ancestry, not a tag or heuristic. Two launch points
detach a subtree, and both go through this helper:

- **pty children.** Everything launched into a terminal.
- **host-service and everything under it.** `host-service-coordinator.ts`
  launches host-service through the same `spawn-helper`
  (`spawn-helper "" <electron> host-service.js`), so its login-shell env probe,
  git and the hooks git runs, `gh`, the agent CLIs it runs for workspace naming
  and chat, and the pty daemon it supervises all start without the port. Measured
  2026-09-07, two weeks after the pty patch shipped (1.24.2): about half of the
  minidumps from patched releases were still foreign, and the host-service tree
  was the one remaining path our code reaches. host-service's own crashes keep
  reaching Sentry through the coordinator's exit handler (`host-service crashed
  (signal …)`, with the output tail), which already carried ~6x more events than
  its minidumps did. The pty daemon's native crashes are no longer captured by
  anything.

Electron's own main, renderer, GPU and utility processes, and the terminal-host
daemon (its only children are the pty subprocesses, which go through node-pty),
keep reporting exactly as before. Two paths stay leaky and are not ours to fix
here: Squirrel.Mac unzips updates with an in-process `ditto`, and a detached
daemon started by a pre-1.24.2 install keeps its old handler until the machine
reboots. A Superset binary a user runs *themselves* in a terminal (e.g. the
bundled `superset` CLI) is on the detached side.

`spawn-helper` is compiled from this source by the node-gyp rebuild that
`bun run install:deps` and electron-builder's `npmRebuild` perform, and
node-pty's loader prefers `build/Release` over the bundled `prebuilds/`, so the
patched helper is the one that ships.

**Guard test:** `apps/desktop/src/pty-crash-ports-patch.test.ts`.

**Regenerating after a version bump** (~5 min):

```bash
bun patch node-pty@<new-version>
# in node_modules/node-pty/src/unix/spawn-helper.cc, before execvp():
#   task_set_exception_ports(mach_task_self(),
#                            EXC_MASK_CRASH | EXC_MASK_RESOURCE | EXC_MASK_GUARD,
#                            MACH_PORT_NULL, EXCEPTION_DEFAULT, THREAD_STATE_NONE);
#   guarded by #if defined(__APPLE__), with #include <mach/mach.h>
bun patch --commit 'node_modules/node-pty'
bun test apps/desktop/src/pty-crash-ports-patch.test.ts
```

**Removing:** upstream could do this properly for every embedder by setting the
ports on the spawn attributes it already builds in `pty_posix_spawn`
(`posix_spawnattr_setexceptionports_np`). If node-pty ships that, the pty side
no longer needs the patch, but `host-service-coordinator.ts` still needs a
port-clearing exec trampoline; keep the patched helper (or ship our own) for it.

## react-native-screens (`react-native-screens@<version>.patch`)

The form sheet scroll view fix this patch used to carry (a dismissed sheet
resizing a recycled `UIScrollView` in the screen that replaced it) is upstream
since 4.30 (#4651). `apps/mobile/react-native-screens-sheet-patch.test.ts` now
checks that the installed package still has it; if a bump loses it, restore the
early return on `_invalidated` in `applyFrameCorrectionForDescendantScrollView`
(`ios/RNSScreen.mm`). Verify in the simulator: open a workspace with two PRs,
tap the PR chip, tap a row, go back, reopen the sheet, tap the other row. The
second PR must show its description and the Files row without scrolling.

### Interactive push

**Why:** Home's right-edge swipe returns to the last workspace, and the pushed
screen follows the finger like the back swipe does. react-native-screens can
only drive a *pop* interactively; UIKit asks for an interaction controller only
when the stack returns a custom animator, and the stack returns none for a
default push.

**What it changes:** `RNSScreenStackView` gets `armInteractivePush`,
`updateInteractivePush:` and `endInteractivePush:`, called by
`apps/mobile/modules/forward-swipe`. The next push after `arm` (JS performs it)
gets `RNSScreenStackAnimator` and an `RNSPercentDrivenInteractiveTransition`.
Progress and the release that arrive before UIKit starts the transition are
kept and applied from the new `onStart` hook. The simple-push animator starts
paused and linear when interactive, like its pop branch. A cancelled push
leaves UIKit's stack, and `RNSScreen` sends `onDismissed`, so JS drops the
route. An arm with no push in 1 s expires. `arm` does not call
`cancelTouchesInParent`: the forward-swipe module resets
`RCTSurfaceTouchHandler` itself when its pan begins, so the row under the
finger does not press on release. A second reset from `arm` throws
"Inconsistency between local and UIKit touch registries".

**Guard test:** `apps/mobile/react-native-screens-interactive-push-patch.test.ts`.

**Regenerating:** re-apply the hunks in `ios/RNSScreenStack.h`,
`ios/RNSScreenStack.mm`, `ios/RNSPercentDrivenInteractiveTransition.{h,mm}` and
`ios/RNSScreenStackAnimator.mm`. Verify in the simulator: open a workspace, go
back, swipe in from Home's right edge, let go past half way and short of it.

### Stacks are not recycled

**Why:** Fabric can unmount a stack while a push or pop still runs, for example
when a rotation or a fold lays out the window. Upstream's `prepareForRecycle`
then calls `setViewControllers:` on that navigation controller, and UIKit
throws "Failed to preempt running transition"
([#5296](https://github.com/software-mansion/react-native-screens/issues/5296)).

**What it changes** (`ios/RNSScreenStack.mm`): `shouldBeRecycled` returns `NO`,
as it does for `RNSScreen`, so Fabric calls `invalidate` and never
`prepareForRecycle`. `invalidate` does the same cleanup without the reset, which
only prepared the controller for reuse.

**Guard test:** `apps/mobile/react-native-screens-stack-recycle-patch.test.ts`.

**Removing:** drop the hunk when a release fixes #5296
([#5564](https://github.com/software-mansion/react-native-screens/pull/5564) is
open).

### Menu images load before the menu is built

**Why:** the workspace Sessions menu shows each agent's logo, a bundled PNG.
`RNSBarButtonItem` builds a `UIAction` with no image and sets `image` when the
loader calls back. `UIMenu` copies its children, so in a release build, where
the load is async, the image goes to an action the menu no longer holds and
every logo is missing. Debug builds load packager assets synchronously, so the
bug shows only in release.

**What it changes** (`ios/helpers/image/RNSImageLoadingHelper.mm`): a
`file://` source (a bundled asset in a release build) also loads synchronously
through `+[RCTConvert UIImage:]`, like a packager asset in debug. Each image
read this way is kept in an `NSCache` keyed by URL, scale and template mode:
every header update rebuilds every menu and its images, and in debug each read
is a synchronous request to Metro on the main thread.

**Guard test:** `apps/mobile/react-native-screens-menu-image-patch.test.ts`.

**Regenerating:** re-apply the hunk. Verify in a release build: open a
workspace with a Claude chat and open the Sessions menu. The row shows the
Claude logo.

## @pierre/trees (`@pierre%2Ftrees@<version>.patch`)

**Why:** DESKTOP-19G, DESKTOP-KR, DESKTOP-P5, DESKTOP-P4 (and DESKTOP-11E's
158 events, which #6789 wrapped at one call site). The path store's segment
walk (`findNodeIdBySegments` in `dist/path-store/src/canonical.js`) resolves
`a/b/c` by looking each segment up in the child index of the node it reached so
far, and reads that index without checking that the node is a directory. When
`a/b` is held as a **file** and the leaf name `c` exists anywhere else in the
tree, the walk reaches the file node and `getDirectoryIndex` throws `Unknown
directory child index for node N` — a different `N` each time, so Sentry files
every occurrence as a fresh issue. `getPathInfo` is documented to return null
for a path the store does not hold, and `getItem`, `isExpanded` and the
selection remap inside `resetPaths` all sit on it. The Files tab feeds it
exactly that shape whenever a loaded directory comes back from the host as a
non-directory (a dangling symlink, or a directory replaced by a file between
listings) while a row beneath it is still selected; the throw leaves the
controller half-reset (store swapped, subscription dropped, projection stale)
until the next refresh. Reproduced against 1.0.0-beta.5; 1.0.0-beta.6 still
carries the same code.

**What it changes** (`dist/path-store/src/canonical.js`): one line in
`findNodeIdBySegments` — return null when the node reached so far is not a
directory, before asking for its child index. Every path-keyed query then
answers "not held" for a path beneath a file, which is what its contract says.

**Guard test:** `apps/desktop/src/pierre-trees-lookup-patch.test.ts`.

**Regenerating after a version bump** (~2 min):

```bash
bun patch @pierre/trees@<new-version>
# in node_modules/@pierre/trees/dist/path-store/src/canonical.js, in
# findNodeIdBySegments, return null when
# !isDirectoryNode(requireNode(state, currentNodeId)) before getDirectoryIndex
bun patch --commit 'node_modules/@pierre/trees'
bun test apps/desktop/src/pierre-trees-lookup-patch.test.ts
```

**Removing:** delete the patch, the `patchedDependencies` entry and the guard
test once @pierre/trees ships a release whose segment walk stops at a file
node.

## @pierre/diffs (`@pierre%2Fdiffs@<version>.patch`)

**Why:** GH #9136 stress testing. The Changes pane showed `VirtualizedFile.render:
rendered a different file than its prepared layout` in place of every visible
diff whenever its patch request failed (reproduced with 3,000 untracked files:
7 errors per load, every load). `VirtualizedFile.finalizeRender` compares the
rendered file with the prepared one by object identity. The renderer can hand
back the result it cached for an earlier, equal file object, so an equal file
throws. `VirtualizedFileDiff.finalizeRender` already compares by target
(`areDiffTargetsEqual`). 1.6.2 is the latest release.

**What it changes** (`dist/components/VirtualizedFile.js`): one line in
`finalizeRender` — compare with `areFileTargetsEqual` (cache key, or name,
contents and language), which the same file already uses everywhere else.

**Guard test:** `apps/desktop/src/pierre-diffs-finalize-render-patch.test.ts`.

**Regenerating after a version bump** (~2 min):

```bash
bun patch @pierre/diffs@<new-version>
# in node_modules/@pierre/diffs/dist/components/VirtualizedFile.js, in
# finalizeRender, replace `this.getRenderedFile() !== this.pendingRender?.file`
# with `!areFileTargetsEqual(this.getRenderedFile(), this.pendingRender?.file)`
bun patch --commit 'node_modules/@pierre/diffs'
bun test apps/desktop/src/pierre-diffs-finalize-render-patch.test.ts
```

`bun patch --commit` can also record deletions of the bundled
`dist/node_modules/.pnpm/@types_*` files. Keep only the `VirtualizedFile.js`
hunk.

**Removing:** delete the patch, the `patchedDependencies` entry and the guard
test once @pierre/diffs ships a release whose `VirtualizedFile.finalizeRender`
compares by target.

## expo-observe (`expo-observe@<version>.patch`)

**Why:** its podspec asks for `swift_version = '6.0'`, and the package keeps
mutable global state (`Observability.swift`) that Swift 6 treats as an error
rather than a warning. Under Xcode 26.3 that fails every local iOS build in a
package nobody imports directly — `expo-observe` arrives as a transitive Expo
SDK dependency. The patch drops that one line to `'5.0'`, which downgrades the
diagnostic and changes no codegen: the package uses no Swift-6-only syntax.

**Guard:** `apps/mobile/expo-observe-swift-version-patch.test.ts`. Check
whether upstream relaxed the podspec before re-applying after an SDK bump.

## expo-web-browser (`expo-web-browser@<version>.patch`)

**Why:** `ASWebAuthenticationSession` calls its completion handler before its
browser has closed. Upstream releases the session in that handler, and UIKit
then releases it again when the close animation ends, which crashes the app
([FB12132525](https://openradar.appspot.com/FB12132525)).
[AppAuth](https://github.com/openid/AppAuth-iOS/pull/985) fixed the same crash.

**What it changes** (`ios/WebAuthSession.swift`): `finish` no longer clears
`authSession`. The module holds the finished session until the next sign-in
replaces it. `dismissAuthSession` still releases it at once; the app does not
call that on iOS.

**Guard test:** `apps/mobile/expo-web-browser-session-patch.test.ts`.

**Removing:** drop the patch when upstream keeps the session after `finish`.

## @better-auth/oauth-provider (`@better-auth%2Foauth-provider@<version>.patch`)

**Why:** the token endpoint rotates the refresh token on every refresh. When a
rotated token is sent again, it treats that as theft and deletes every refresh
and access token the user holds for that client, on every machine. Several CLI
processes on one machine, or the CLI and a host-service, refresh at the same
moment as a matter of course, and a client that loses a response retries it.
Both send the rotated token again within seconds, and the user is logged out
everywhere (GH #8426). A check in a `before` hook cannot fix this: between the
hook's read and the provider's read, another request can rotate the token.

**What it changes** (`dist/authorize-*.mjs`, `handleRefreshTokenGrant`): when the
token was revoked less than 10 minutes ago, the request still fails with
`invalid_grant` but the token family is kept, and the server logs a
`[oauth-refresh-reuse-grace]` warning so a stolen-token reuse stays visible.
Reuse after 10 minutes still deletes it. The CLI and the host-service retry a refresh with an unknown
outcome only within 5 minutes (`REFRESH_TIMINGS.retryWindowMs` in
`packages/shared/src/oauth-refresh.ts`), so keep that below this window. The
guard test checks it.

**Resource binding:** 1.7.32 checks requested resources only when the grant
already lists one. If authorization omits the resource, the grant is empty.
Exchange and refresh default to the stored resources. The provider signs
`paradev_resource_binding` so the web page shows resources only for requests
from a provider with this check. Reuse of a rotated token still goes through
the grace policy regardless of the target. Store an empty array so only pre-upgrade
rows use `legacyRefreshResources`. Released CLI clients always use the product
API. Other old clients must authorize again to request a resource.

**Startup:** importing auth also happens during builds and in tests without a
database. Skip the eager resource seed in `init`. The provider calls the same
idempotent seed on the first resource lookup.

**Guard test:** `packages/auth/src/oauth-provider-refresh-grace-patch.test.ts`.
It runs the installed provider against an in-memory database.

**Regenerating after a version bump:** `bun patch @better-auth/oauth-provider`,
carry forward the resource checks, lazy seed and grace period (keep the
`superset-patch: refresh-reuse-grace` comment), `bun patch --commit
'node_modules/@better-auth/oauth-provider'`, then
`bun test packages/auth/src/oauth-provider-refresh-grace-patch.test.ts`.

## react-native (`react-native@<version>.patch`)

**Why:** On iPhone Duo the status bar and navigation buttons sit in a column on
one side of the window. UIKit reports it as a side safe area, but
`ScrollView`'s `contentInsetAdjustmentBehavior` only clears the safe area along
the scrolling axis, so list rows run under the column. The upstream fix is
facebook/react-native#59194 (open), built on #58109
(`experimental_onSafeAreaInsetsChange`, on `main` since 2026-10-09). Neither is
in 0.88.

**What it changes:** the iOS and shared parts of both PRs. A `View` reports its
native safe-area insets; a `ScrollView` whose `contentInsetAdjustmentBehavior`
is not `never` pads its content container by the insets across its scrolling
axis, and `RCTEnhancedScrollView` stops UIKit adding the same inset again. bun
cannot apply a patch that creates files, so the two new modules of the PRs
(`getSafeAreaContentPadding`, `warnOnRepeatedSafeAreaInsetsChanges`) are
inlined at the end of `ScrollView.js` and `View.js`. The native half is in
React Native's core, so `app.config.ts` sets `buildReactNativeFromSource`.

**Guard test:** `apps/mobile/react-native-safe-area-scroll-patch.test.ts`.

**Removing:** delete the patch, its `patchedDependencies` entry and
`buildReactNativeFromSource` once the React Native in use ships #59194.

**Regenerating:** apply `gh pr diff 58109` and `gh pr diff 59194` (React Native
repo, without Android, tests, rn-tester and API snapshots) to a copy of the
package with `patch -p3`, inline the two new files as above, and write
`git diff` as the patch. Verify on the folded iPhone Duo: Settings rows end
before the button column.

## electron-chrome-web-store (`electron-chrome-web-store@<version>.patch`)

**Why:** the package reads the CRX3 header and checks that the declared
extension ID matches a public key, but never verifies a signature, and it
unpacks CRX2 files with no check at all. HTTPS to Google is then the only guard
on code that runs in every page of the browser pane. Installs and updates
download, parse and unpack in one internal call chain (`downloadExtensionFromURL`
→ `parseCrx` → `unpackCrx`), so no option or hook of the package can see the
bytes in between.

**What it changes** (`dist/cjs/browser/index.js`, `dist/esm/browser/index.mjs`
and the types): `parseCrx`, the one function every install and update passes
through, first calls a verifier set with the new `setCrxVerifier` export, and
refuses every CRX while none is set. It also exports the existing
`downloadExtensionFromURL`, so a test can serve a CRX from a local server. The
verifier is `apps/desktop/src/main/lib/browser/extension-host/crx3.ts`.

Two more changes. The store page's preload swaps "Chrome" for the app name in
every label on every pass, so a name that contains "Chrome" (a dev build's
does) grew without end; `updateBranding` now skips a label that already holds
the name. And the store's Remove ignored `showConfirmDialog` and deleted the
extension at once; a new `onUninstall` option hands the removal to the app,
which asks first and removes through its own path.

**Guard test:** `apps/desktop/src/main/lib/browser/extension-host/web-store.test.ts`.
It downloads a real Web Store CRX, the same bytes with one flipped byte, and an
unsigned CRX2 through the installed package, and checks that only the first
reaches disk. Without the patch its imports do not exist and typecheck fails.
Its second test runs the installed `updateBranding` five times with an app name
that contains "Chrome" and expects the name once.

**Regenerating after a version bump:** `CI=1 bun patch electron-chrome-web-store`
(without `CI=1` it runs the native rebuild), make the same change in `parseCrx`
and both export lists of both bundles, `CI=1 bun patch --commit
'node_modules/electron-chrome-web-store'`, then run the guard test.

## electron-chrome-extensions (`electron-chrome-extensions@<version>.patch`)

**Why:** the package checks almost no extension permissions at its API
boundary.

1. The router takes the extension ID from the IPC message and runs the handler
   as that extension. A renderer that reaches raw IPC could then act as another
   extension, for example LastPass, for tabs, windows, menus and toolbar
   actions.
2. Every extension gets each tab's `url`, `pendingUrl`, `title` and
   `favIconUrl` from `tabs.*`, and again inside each window's `tabs` from
   `windows.*`, whatever its permissions. The install dialog warns about
   browsing history only for `tabs`.
3. The preload gives every extension `chrome.cookies`. With no permission, an
   extension could read, set and remove any site's cookies, session cookies
   included, and `cookies.onChanged` went to all of them.
4. Every frame navigation, with its URL, went to every extension through
   `webNavigation.*` events, and `getFrame`/`getAllFrames` had no check.
5. `notifications.*` and `contextMenus.*` had no permission check.
   `permissions.request` granted without asking when the app had no prompt,
   and its grants were never read.

**What it changes** (`dist/cjs/index.js`, `dist/esm/index.mjs`):

1. The router's `crx-msg`, `crx-add-listener` and `crx-remove-listener`
   handlers derive the ID from the sender (the frame's URL, or the service
   worker's scope) and refuse a message whose ID differs. A message with no ID
   (the app's own UI) still passes; handlers that need an extension already
   refuse it.
2. One table, `extensionApiRules`, keyed by handler and event name, holds
   Chrome's rule for the `tabs`, `windows`, `cookies`, `webNavigation`,
   `notifications` and `contextMenus` namespaces (`ruledApiNamespaces`). A rule names the API permission it needs (`permission`), a
   check on the call's arguments (`allowed`), and a filter for the result
   (`result`) or for an event's arguments (`args`), run for the extension that
   calls or listens. `onExtensionMessage` refuses the call before the handler
   runs and filters what it returns. `sendEvent` skips a listener without the
   permission, filters the arguments per listener, and skips it when the filter
   returns nothing. A name in those namespaces with no rule fails closed:
   the call throws, and the event goes to nobody.
3. Tabs: an extension sees the four fields with `tabs`, a host permission
   (`permissions` or `host_permissions`) that matches the tab's URL, or
   `activeTab` on the active tab (`canSeeTabUrl`). Otherwise it gets a copy
   without them (`tabDetailsForExtension`); the `tabDetailsCache` entry stays
   whole. `tabs.query` matches no hidden tab on `url` or `title`, and an
   `onUpdated` whose only changes were hidden fields is dropped.
   `browserAction.onClicked` and `tabs.onCreated` carry the tab through the
   same filter. `tabs.insertCSS` needs a host permission or `activeTab` for the
   tab. Windows: each embedded tab goes through the same filter, in a copy of
   the cached window.
4. Cookies: every call and `onChanged` needs `cookies`. A cookie is visible
   only with a host permission for its URL (`https` or `http` by `secure`, its
   domain, its path), as Chrome builds it. `get` returns `null` and `getAll`
   leaves out the others; `set` and `remove` throw without a host permission
   for `details.url`.
5. webNavigation: every call and event needs `webNavigation`. Notifications
   and context menus: every call and event needs `notifications` or
   `contextMenus`.
6. Grants: an extension holds its manifest's `permissions` and
   `host_permissions`, plus what `permissions.request` granted
   (`grantedPermissions`, kept in `runtimeGrants` until the extension
   unloads). `request` takes only what the manifest declares as required or
   optional; a host pattern covers origins, never an API permission
   (`originCovered`). It asks the app, refuses when the app has no prompt, and
   sends `permissions.onAdded`. `remove` refuses a required entry. `getAll`
   and `contains` read the same grants.
7. `activeTab`: a click on the extension's toolbar button or one of its
   context-menu items grants it for that tab's origin (`grantActiveTab`). It
   ends when the tab moves to another origin or closes, and a return to the
   origin does not bring it back.
8. `browserAction.getState` and `browserAction.activate` are no longer IPC
   handlers; the app calls them in the main process. `windows.create`,
   `tabs.create` and `tabs.update` refuse `file:` and `data:` URLs, as they
   already refused `chrome:` and `javascript:`. With no window focused,
   `windows.getCurrent` and `windows.getLastFocused` answer the newest open
   window, and throw as in Chrome when none is open.

9. Context menus: `create`, `update`, `remove` and `removeAll` emit
   `context-menus-changed` with the extension's items, and
   `restoreContextMenuItems` puts saved items back without an event. The app
   keeps them across restarts, as Chrome does (`extension-lifecycle.ts`).
   `contextMenus.update` is a real handler, with a rule, instead of a no-op.
10. Native messaging: the package's `runtime.connectNative` and
   `runtime.sendNativeMessage` handlers are removed. They read one message per
   chunk of host output, counted characters instead of bytes, and left hosts
   running. The app's `extension-host/native-messaging/` is the only path.
11. `tabs.query` applies `currentWindow` and `lastFocusedWindow`, which the
   package read and ignored, so every window's active tab came back and the
   caller took the first. A password manager filling a field in a sign-in
   popup got the pane behind it instead. Both flags answer for the focused
   window — resolved through `getLastFocusedWindow`, so a query agrees with
   `windows.getCurrent` when no window has recorded focus and the newest one
   stands in. A window that is focused when
   it is added becomes that window: Chromium focuses a popup as it opens it,
   before the app hands it over, so waiting for a `focus` event left the
   extension answering for the window behind the popup.
12. Window and tab shape: a window's `type` comes from the app
   (`windowType` in `ChromeExtensionImpl`) instead of always being `"normal"`,
   and `windows.getAll` filters on `windowTypes`. A tab's `index` is its
   position in its own window instead of `-1`, and `tabs.query` stops
   renumbering `index` by the position in the result it returns — the two
   together are what makes `index` mean anything. `query` also applies
   `index` and `windowType`.

**What it changes** (`dist/chrome-extension-api.preload.js`): `chrome.storage`
is no longer replaced. The package made `sync` and `managed` the same object
as `local`; the app's `shimChromeStorage` gives each its own area instead.
`contextMenus.update` calls the handler. The `runtime.connectNative` and
`runtime.sendNativeMessage` entries are removed; the app's shim adds its own.

Host patterns are matched by scheme, host and path, not by the package's
`matchesPattern` glob, which lets `*://*.example.com/*` match any URL that
contains `.example.com/`.

**Guard test:** `apps/desktop/src/main/lib/browser/extension-host/electron-chrome-extensions-patch.test.ts`.
It loads the router, `TabsAPI`, `WindowsAPI`, `CookiesAPI` and
`WebNavigationAPI` from both installed bundles, with fake Electron objects. It
runs `assertSenderIsExtension` against a popup that claims another extension's
ID and a website that claims one. It calls handlers through
`onExtensionMessage` and fires events through `sendEvent`, as extensions with
no permission, `tabs`, a host permission, `activeTab`, `cookies` with and
without a host, `webNavigation`, `notifications` and `contextMenus`, and
through `permissions.request`. Two tests list every handler the API classes
register and every event name their code sends, and fail when one has no rule
in `extensionApiRules`. One drives `ContextMenusAPI` through each handler and
`restoreContextMenuItems`, and one reads the preload for the two changes there.
Four more cover the window a query answers for and the shape it answers with:
`tabs.query` with `currentWindow`, `observeWindow` on a window that already has
focus, `windows.getAll` with `windowTypes`, and `tabs.query` on `index` and
`windowType`.

**Regenerating after a version bump:** `CI=1 bun patch electron-chrome-extensions`.
In both bundles: add `senderExtensionId` and `assertSenderIsExtension` before
`RoutingDelegate` and call it first in the three handlers; add the helpers and
the table (`TAB_URL_FIELDS` to `hasApiPermission`) after `matchesTitlePattern`;
add the `canSeeTabUrl`, `inFocusedWindow`, `index` and `windowType` lines to the
`TabsAPI.query` filter and drop its trailing `index` renumbering; add
`windowTypeOf` and `tabIndexOf` before `tabDetailsForExtension` and call them
from `createWindowDetails` and `createTabDetails`; add the `windowTypes` filter
to `WindowsAPI.getAll` and the `isFocused` line to `WindowsAPI.observeWindow`;
add `windowType` to `ChromeExtensionImpl` in `dist/types/browser/impl.d.ts`;
add `update` and
`emitChanged` to `ContextMenusAPI` and `restoreContextMenuItems` after
`addWindow`; remove the `runtime.connectNative`, `runtime.disconnectNative`
and `runtime.sendNativeMessage` handlers from `RuntimeAPI`. In the preload,
delete the `storage` entry, the `connectNative` and `sendNativeMessage` entries,
and the `noop` option of `contextMenus.update`. In
`ExtensionRouter.onExtensionMessage`, look up `extensionApiRule(handlerName)`
before the handler runs and pass the result through `apiRule.result`; in
`sendEvent`, look up `extensionApiRule(eventName)` and check and filter per
listener. Then `CI=1 bun patch --commit
'node_modules/electron-chrome-extensions'`, drop the empty `.bun-tag-*` entry
it adds, run `bun install`, and run the guard test. A new handler or event in
a ruled namespace fails that test until it has a rule.

## @vercel/sandbox and @vercel/drives (`@vercel%2Fsandbox@<version>.patch`, `@vercel%2Fdrives@<version>.patch`)

**Why:** from 4.0.0 the SDK imports `Dispatcher1Wrapper` and `fetch` from
`undici` 8. Bun replaces the bare `undici` specifier with its own built-in
module, which has no `Dispatcher1Wrapper` (checked on Bun 1.4.3, 1.4.4 and the
2026-11-12 canary), so the SDK fails at import: `Export named
'Dispatcher1Wrapper' not found in module 'undici'`. Every Bun test that
reaches `packages/trpc/src/lib/sandbox/vercel.ts` fails, and so do
`bun run release` and the other `packages/sandbox` scripts. Node is not
affected.

From 5.0.0 the SDK re-exports drives from `@vercel/drives`, which has the same
import, so both packages are patched.

**What it changes** (`dist/api-client/base-client.js` and `.cjs` in the SDK,
`dist/api-client/base-client.js` in drives): the import specifier `undici`
becomes `undici/index.js`. Bun does not replace a path
import, so it loads the undici 8 the SDK depends on. Under Node both
specifiers resolve to the same file.

**Guard test:** `packages/trpc/src/lib/sandbox/vercel-sandbox-undici-patch.test.ts`.

**Regenerating after a version bump:** first check if the patch is still
needed: `bun -e 'import("@vercel/sandbox")'` without it. If the import
succeeds, delete the patch, this section and the guard test. If not,
`bun patch @vercel/sandbox` (and `@vercel/drives`), change the specifiers,
`bun patch --commit 'node_modules/@vercel/<name>'`, delete the copies `bun patch`
leaves at `node_modules/@vercel/<name>`, run `bun install`, then run the guard test.

## sonner (`sonner@<version>.patch`)

**Why:** #9938. Sonner treats a `loading` toast as not dismissable: it hides the
close button and ignores swipe for that type, even with `closeButton` set on the
`Toaster`. A loading toast stays until code replaces it, so a slow merge queue
left "Adding to queue…" toasts on screen with no way to close them. Any loading
toast must be dismissable by the user.

**What it changes** (`dist/index.js` and `dist/index.mjs`): two lines in
`Toast`. `disabled` is no longer `true` for loading toasts (it gated swipe and
the close click), and the close button renders for every type. Loading toasts
still do not auto-close.

**Guard test:** `apps/desktop/src/sonner-dismissable-loading-patch.test.ts`.

**Regenerating after a version bump** (~2 min):

```bash
bun patch sonner@<new-version>
# in node_modules/sonner/dist/index.{js,mjs}: set `const disabled = false;`
# and drop `&& toastType !== 'loading'` from the close button condition
bun patch --commit 'node_modules/sonner'
bun test apps/desktop/src/sonner-dismissable-loading-patch.test.ts
```

**Removing:** delete the patch, the `patchedDependencies` entry and the guard
test once sonner lets loading toasts be dismissed.

## @vitest/browser (`@vitest%2Fbrowser@<version>.patch`)

**Why:** the story tests (`bun run test:stories`) open one WebSocket per story file. On a small CI
runner the first attempt sometimes drops before it opens. Vitest reconnects, but the code that
waits for the connection still holds the promise of the first attempt, so the file never starts
and the run fails after 60 s with `Cannot connect to the server in 60 seconds`. Every test
passes; a different file is hit each time. It failed 2 of 8 Stories runs with 220 story files and
did not reproduce on a laptop. Upstream:
[vitest-dev/vitest#10166](https://github.com/vitest-dev/vitest/issues/10166), open, no released
fix.

**What it changes** (`dist/client.js`, `registerWS`): one pending promise is kept across
reconnect attempts, so a waiter resolves when any attempt opens.

**Guard test:** `apps/storybook/vitestBrowserReconnectPatch.test.ts`. It drops the first socket
of the installed client and checks that an earlier waiter resolves on the reconnect.

**Regenerating after a version bump:** check whether the upstream issue is fixed in the new
version. If it is, delete the patch, this section and the test. If not, `bun patch
@vitest/browser`, make the same edit, `bun patch --commit 'node_modules/@vitest/browser'`, then
`bun test apps/storybook/vitestBrowserReconnectPatch.test.ts`.

## @trpc/server (`@trpc%2Fserver@<version>.patch`)

**Why:** DESKTOP-2D2. `createLineAccumulator`, which `httpBatchStreamLink` uses to read
every batch response, appends each network chunk to the unfinished line and splits the whole
line again. The cost is quadratic in the length of the line, and each split needs a new
contiguous copy of it. Large responses, above all when they overlap, can run the renderer out
of heap address space. The crash reports stop on this split.

**What it changes** (`createLineAccumulator` in both `dist/resolveResponse-*` bundles): split
only the new chunk. This is the upstream code from 11.36.11.

**Guard test:** `apps/desktop/src/trpc-line-accumulator-patch.test.ts`.

**Removing:** at 11.36.11 or later, delete the patch, this section and the `patchedDependencies`
entry. Keep the guard test until the upgrade passes it.
