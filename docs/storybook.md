# Storybook

One Storybook, `apps/storybook`, shows the stories of `packages/ui`, `packages/chat-ui`,
`packages/panes`, the desktop renderer and the Next.js web app `apps/web`. Mobile has its own on-device Storybook (last section).

## Commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `bun run storybook` | Starts Storybook on http://localhost:6006. |
| `bun run test:stories` | Renders every story in headless Chromium and runs its `play` function. |
| `bun run build:storybook` | Writes the static site to `apps/storybook/storybook-static`. |

Run one file or one story from `apps/storybook`. These commands skip the generate step, so run
`bun run generate` there first on a clean checkout:

```bash
bunx vitest run --project=storybook DateRangePicker
bunx vitest run --project=storybook DateRangePicker -t "Keyboard"
```

The first run on a machine needs Chromium: `bun x playwright install chromium` in `apps/storybook`.

All three commands first compile the Lingui catalogs and generate the desktop file icons, because
both are generated files that stories import.

## Where things are

| Path | Purpose |
| --- | --- |
| `apps/storybook/.storybook/main.ts` | Story globs, addons, Vite config. |
| `apps/storybook/.storybook/preview.tsx` | Theme, shell and locale toolbar, decorators for all stories. |
| `apps/storybook/.storybook/surfaces/` | The two stylesheets (web and desktop) and the rule that picks one. |
| `apps/storybook/vitest.config.ts` | The story test project and the screenshot project. |
| `apps/storybook/.storybook/screenshots/setup.ts` | Takes and compares the screenshots. |
| `apps/desktop/src/renderer/lib/storybook/preview.tsx` | Providers for desktop stories. |
| `apps/web/src/lib/storybook/` | Stand-ins for Next.js and server modules, and providers for web app stories. |
| `<Component>.stories.tsx` | Next to the component, in the same folder. |

## Write a story

```tsx
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./button";

const meta = {
	title: "UI/Button",
	component: Button,
	args: { children: "Save changes", onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Destructive: Story = {
	args: { variant: "destructive", children: "Delete project" },
};
```

Rules:

1. **One state per story.** Each story shows something no other story shows: a variant, a size,
   loading, empty, error, disabled, long text, a permission difference.
   `packages/ui/src/components/CloudUsagePage/CloudUsagePage.stories.tsx` is the model.
2. **Real content.** Use text and data a user could see. Do not use "Lorem ipsum" or "Test".
3. **Fixed input.** No `Date.now()`, `new Date()` without an argument, `Math.random()`, network
   request or remote image. Pass dates and ids as constants. A story must look the same on every
   run.
4. **Data comes in as props.** Put shared sample data in `fixtures.ts` next to the story.
5. **Callbacks are `fn()`** from `storybook/test`, so the Actions panel shows calls and a `play`
   function can assert on them.
6. **Layout belongs to the story.** The default layout is `fullscreen` with no padding for web
   stories. Add a decorator when the component needs a frame:

   ```tsx
   decorators: [(Story) => <div className="w-80 p-6"><Story /></div>],
   ```

7. **No scratch stories.** Delete a story that you wrote only to check one change.
8. **Do not change a component to make its story work.** If a component cannot render in a
   story, see "When a story cannot render".

### Titles

| Code | Title |
| --- | --- |
| `packages/ui/src/components/ui/*` | `UI/<Name>` |
| `packages/ui/src/components/ai-elements/*` | `AI Elements/<Name>` |
| `packages/ui/src/atoms/*` | `Atoms/<Name>` |
| Other `packages/ui` components | `<Feature>/<Part>`, for example `Cloud usage/Overview` |
| `packages/chat-ui` | `Chat/<Name>` |
| `packages/panes` | `Panes/<Name>` |
| Desktop renderer | No title. Storybook uses the file path and puts it under `Desktop/`. |
| `apps/web` | `<Area>/<Part>`, for example `Integrations/Slack/Connection controls`. Storybook adds `Web/`. |

### Interactions

Use a `play` function when a state needs a click or a key press: an open menu, a filled form, a
keyboard path.

```tsx
import { expect, userEvent, waitFor, within } from "storybook/test";

export const Open: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
	},
};
```

- Menus, dialogs and popovers render in a portal. Query them with `within(document.body)`.
- Wait for a result with `findBy…` or `waitFor`. Never use a fixed delay.
- An overlay animates in. Put the visibility check in `waitFor`; `expect(await findBy…).toBeVisible()`
  can run during the animation and fail.
- Before you click a trigger a second time, wait until the first overlay is gone. A click during
  the close animation does nothing.
- The test viewport is 1280 by 800.

### What a `play` function asserts

A `play` function first brings the story to its state. An assertion after that must fail when a
bug a user can see or hear comes back. Keep these:

- Focus after an action, and a path done with the keyboard only.
- The accessible name of a control, as a screen reader says it.
- Content that is cut, or outside its box.
- The state shown after our own logic ran, and the payload our code gives a callback.

Do not write these. They pass today, fail on any deliberate change, and catch no bug:

- A check that only reads the story's own `args`, fixture or mock, or text that the component
  shows unchanged. A check of output that the component formats, maps, cuts or can drop is good.
- A check that a library works, where no code of ours decides the result: a bare Radix menu
  opens, a checkbox toggles. A check of our own wiring (our trigger, our handler) is good.
- A class name, a DOM shape, an exact size, colour, duration or copy that is not a requirement.
- A test of logic that lives in the story file.
- A second check of a behaviour that another story or unit test covers.

Before you keep an assertion, break the component in the way it guards and see the test fail.

## Themes and surfaces

The web apps and the desktop app use different color tokens. Each story gets the stylesheet of
the code it belongs to:

- **web**: stories in `packages/ui` and `packages/chat-ui`. Stylesheet `packages/ui/src/globals.css`.
- **webApp**: stories in `apps/web`. Stylesheet `apps/web/src/app/globals.css`, which adds the
  app's own tokens to the `packages/ui` ones.
- **desktop**: stories in the desktop renderer and `packages/panes`. Stylesheet
  `apps/desktop/src/renderer/globals.css`, with a padded frame and a `TooltipProvider`.

The rule reads the story title: `Desktop/…` and `Panes/…` get the desktop surface, `Web/…` gets
the webApp surface. The title is
the only story location that the browser and the story tests both have. A story can ask for the
other surface with `parameters: { surface: "desktop" }`.

The toolbar has three switches. **Theme** is dark or light. **Shell** is the settings shell width
(web or desktop) that page stories such as the cloud usage pages read from `context.globals.shell`.
**Locale** shows the story in any locale of `SUPPORTED_LOCALES`. It loads that catalog before the
story renders and sets `lang` on the page. Open a story in a locale from a URL with
`&globals=locale:de`. The default is `en`, and the story tests always run in English.

## Desktop stories

Stories have no main process, no cloud API and no database. The providers in
`apps/desktop/src/renderer/lib/storybook/preview.tsx` give every story:

- an Electron tRPC client and a cloud tRPC client whose calls never answer, so a query stays in
  its loading state;
- a React Query client for components that call `useQuery` directly;
- a collections context in which every collection is empty.

To show a state that needs an Electron answer, wrap the story in `StoryElectronTrpcProvider`
from `apps/desktop/src/renderer/lib/storybook/StoryElectronTrpcProvider`. It answers the
procedures you name, by path, and leaves every other call pending:

```tsx
<StoryElectronTrpcProvider answers={{ "settings.getLanguage": () => "ja" }}>
	<Story />
</StoryElectronTrpcProvider>
```

A function that throws gives an error result.

`StoryCloudTrpcProvider` from `apps/desktop/src/renderer/lib/storybook/StoryCloudTrpcProvider`
does the same for cloud tRPC calls (`cloudTrpc`), for example `"apiKey.list": () => []`. It does
not answer `authClient` calls: a component that reads the session makes a network request and
has no story. A component that uses `Link` or `useNavigate` needs `StoryRouter` from
`apps/desktop/src/renderer/lib/storybook/StoryRouter`, a memory router that does not change the
page URL.

`apps/storybook/.storybook/main.ts` sets `process.platform` to `"darwin"` for every story.

So a component that reads data renders its loading or empty state. To show real states, split the
component: a container that reads data, and a view that takes props. Write the story for the view.
Most desktop stories already work this way.

## Web app stories

`apps/web` is a Next.js app, but Storybook builds with Vite and has no Next server. A Vite plugin
in `apps/storybook/.storybook/main.ts` replaces these imports with files in
`apps/web/src/lib/storybook/` when the importing file is in `apps/web/src`:

| Import | Stand-in |
| --- | --- |
| `next/link` | An `<a>` that logs the target in the Actions panel and does not navigate. |
| `next/navigation` | `useRouter` returns `storyRouter`, whose methods are `fn()` spies. `usePathname` and `useSearchParams` read the story parameters. |
| `next/image` | A plain `<img>`. |
| `@/env` | Fixed public URLs. |
| `@/trpc/react` | A tRPC client that answers from the story parameters. |
| `@superset/auth/client` | `useSession` reads the story parameters. Other methods are `fn()` spies. |

The map is `STAND_INS` in `apps/web/src/lib/storybook/standIns.ts`. App code never imports these
files, so the Next build does not include them.

Every `Web/…` story also gets a query client with no retries, a `Toaster`, and the parameters
below. Set them with `webParameters` from `@/lib/storybook/story-context`:

```tsx
import { webParameters } from "@/lib/storybook/story-context";
import { trpcError } from "@/lib/storybook/trpc-react";

export const UpdateFailed: Story = {
	parameters: webParameters({
		pathname: "/integrations/linear",
		trpc: {
			"integration.linear.getTeams": [{ id: "team_eng", name: "Engineering", key: "ENG" }],
			"integration.linear.updateConfig": trpcError("Linear is unavailable"),
		},
	}),
};
```

- `trpc`: procedure path to answer. The answer is data, a function of the input, or
  `trpcError(message)`. A procedure that is not in the map never answers, so its query stays in
  its loading state. Storybook merges the `web` parameters of the meta and the story, so a story
  cannot remove an answer that the meta gives: set that path to `PENDING` instead.
- `session`: the signed-in session. The default is `STORY_SESSION` in `fixtures.ts`; `null` is
  signed out.
- `pathname`, `searchParams` and `params`: what `usePathname`, `useSearchParams` and
  `useParams` return.

A web story cannot leave the story frame. When a component sets `window.location` to another
page or to a `paradev://` deep link, `leave-page-guard.ts` cancels the navigation and logs the URL in
the Actions panel, so browsing Storybook never opens the desktop app. It uses the Navigation API.

A component that reads the clock with `new Date()` gets a fixed date from `freezeTime`:

```tsx
beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
```

The `Toaster` follows the Theme switch in the toolbar.

`apps/web/public` is a static directory of the Storybook, so `/title.svg` and the other public
files load. `process.env.NODE_ENV` is `"development"` in every story, so development-only UI,
such as the local admin sign-in button, shows.

What has stories: the client components in `app/**/components`, `app/design` and `components/`,
and the client pages (integrations, account settings, sign-up, account pending deletion, plugin
deep link). Pages and components that read data on the server have none.

Server components, pages that fetch data on the server, and code that imports `next/headers`,
`@/trpc/server` or `@/lib/i18n-server` have no stories. Do not split them for Storybook.

## When a story cannot render

| Error | Cause | Fix |
| --- | --- | --- |
| `useX must be used within XProvider` | The component needs a context. | Add the provider as a decorator in the story. If many desktop stories need it, add it to the desktop story providers. |
| `Unable to find tRPC Context` | A tRPC client other than the Electron or cloud one. | Same as above. |
| `process is not defined` | Code reads a Node global. | Add a `define` entry in `apps/storybook/.storybook/main.ts`. |
| `Failed to fetch dynamically imported module` | A module throws while it loads. | Run the story test for the file; the terminal shows the real error. |
| Classes have no effect | Tailwind did not scan the folder. | Add an `@source` line to the stylesheet in `apps/storybook/.storybook/surfaces/`. |
| `Could not resolve "../locales/en/messages"` | Generated files are missing. | Run `bun run --cwd apps/storybook generate`. |
| `Invalid environment variables` or a request to the API in a web story | A web module imports `@/env`, `@/trpc/react` or the auth client by another path. | Import it by the path in `STAND_INS`, or add the path to `STAND_INS`. |

## Tests and CI

- Every story is a test. A story with no `play` function passes when it renders without an error.
- CI job **Stories** runs `bun run test:stories` on every pull request commit and on every push to `main`.
- A flaky story test is a broken test. Find the cause: a missing wait, a clock, an animation.
  Do not add a retry or a delay.
- Accessibility checks run in the Accessibility panel and report only
  (`a11y: { test: "todo" }` in `preview.tsx`). To make a story fail on a violation, set
  `parameters: { a11y: { test: "error" } }` on the story or on its `meta`.
- To leave a story out of the tests, set `tags: ["!test"]` and write the reason in a comment.
  Use this only for a story that cannot be made stable, such as a live animation.

### Default checks

Two checks run on every pull request. They only report for now. Each one has a switch in
`apps/storybook/.storybook/checks/config.ts`. Set the switch to `true` to make the check fail CI.

| Check | What it does | Where the result shows | Switch |
| --- | --- | --- | --- |
| Layout | After each story and its `play` function, runs the layout checks from `apps/desktop/src/renderer/lib/storybook/layoutChecks` on the story canvas: no element outside the canvas and no text or in-flow child past the edge of its parent (`inside-box`), no text of three or more words narrower than 64 px that wraps or is cut off (`squeezed-text`), no horizontal page scroll (`page-scroll`). | A list (story id, check, element) at the end of `bun run test:stories`, and in the summary of the CI job **Stories**. | `LAYOUT_CHECKS_BLOCK` |
| Story coverage | Lists each component folder in the desktop chat folders, `packages/chat-ui` and `apps/mobile` that has no `.stories.tsx` file. | The output of `apps/storybook/storyCoverage/storyCoverage.test.ts` in the CI job **Test**. | `STORY_COVERAGE_BLOCKS` |

A story that calls `expectSoundLayout` or another layout check in its `play` function still fails
on a problem. The switch does not change that.

The check does not report:

- A short label that fits on one line, such as "1 of 4".
- Visually hidden text, such as an `sr-only` label of an icon button.
- An absolute element that sits outside its parent, such as a badge or a menu. It must still
  stay inside the canvas.
- A fixed element inside the window, such as a toast. A fixed element wholly outside the
  window, such as a closed off-canvas sidebar, is not on screen.
- A child that goes past its parent only by its own negative margin, such as a `-mx-1` hover
  background.
- Content outside an element with a `mask-image` or `clip-path`, which do not show it.
- An element with opacity 0, or one that a transform animation moves, such as a toast that
  slides in or a shimmer.

A story that is wider than the canvas, or than the pane of its meta, on purpose declares it with
the reason. The check then skips the left and right edges and the page scroll, and still checks
the rest:

```tsx
parameters: { layoutChecks: { wide: "Shows the pane at 960 px inside a 640 px meta pane" } },
```

To turn the layout check off for one story or a whole file, give the reason:

```tsx
parameters: { layoutChecks: { skip: "Fixtures for the layout check itself" } },
```

The fixtures in `layoutChecks.stories.tsx` next to the check show each case.

A component folder that cannot have a story yet goes in
`apps/storybook/storyCoverage/allowList.ts`, with the blocker. Remove the entry when the story
exists.

## Screenshot tests

A trial. A few desktop chat stories are also compared with a stored picture, so a change that
makes them look different shows in CI. The step reports only and does not fail the job.

**Opt a story in.** Add the `screenshot` tag to the story (or to the `meta` for every story in
the file):

```tsx
export const NarrowPending: Story = {
	tags: ["screenshot"],
	parameters: { paneWidth: 320 },
};
```

Each tagged story gives two pictures, dark and light, in
`apps/storybook/__screenshots__/linux/<Component>/<Story>-<theme>.png`. The picture is the
desktop story frame. The test freezes the clock with `freezeTime`, stops animations, hides the
caret and uses UTC and `en-US`. A story in another locale sets `globals: { locale: "de" }`.
Keep the set small: the step runs in about 20 seconds on CI for 21 stories.

**Run it.** `bun run --cwd apps/storybook test:screenshots` (run `generate` there first on a clean
checkout). Fonts differ between machines, so only the CI runner makes the baselines. A run
without `CI=true` writes its own pictures to `__screenshots__/local-<platform>`, which git
ignores, so a local run on Linux cannot change the CI baselines.

**Update a baseline in a pull request.** When CI step "Compare story screenshots" reports a
change, the job summary lists the stories and the `story-screenshot-diffs` artifact has the new
picture (`-actual`) and, when the size did not change, the difference (`-diff`). If the change
is correct, add the label `update-screenshots` to the pull request, or run the workflow
"Story screenshot baselines" on your branch:

```bash
gh workflow run story-screenshots.yml --ref <branch>
```

It makes all baselines on the CI runner and pushes one commit to the branch. GitHub does not
start CI for a commit that a workflow pushes, so pull it and push your next commit to get a run.
It cannot push to a branch in a fork.

**Make the step blocking.** In `.github/workflows/ci.yml`, job `stories`, remove
`continue-on-error: true` from step "Compare story screenshots". Do it only after the step has
given zero difference on repeated runs of the same commit. Do not raise the comparator
threshold to make a story pass: find what moves.

## When to write a story

- A new or changed component in `packages/ui`, `packages/chat-ui` or `packages/panes`.
- A desktop component with three or more visual states.
- A bug in how a state looks: add the state as a story with the fix.

This is a review rule. CI reports chat and mobile components without a story (see "Default checks").

## When a story shows a defect

A story shows one caller in one state. Before you change the component:

1. Find where the current behaviour came from: `git blame <file>` or
   `git log -L <start>,<end>:<file>` for the line, `git log -S '<text>'` for text that was removed,
   then the pull request
   and the comment next to the code. If it was chosen on purpose, do not change it. Report it.
   Do not rewrite a comment that gives a reason.
2. For a shared component, a prop default, a token or a global style, list the callers and look
   at the result in more than one.
3. For a behaviour, list each way a user reaches it (button, hotkey, menu) and make the change in
   the code they share.
4. Check the result in the running app. A story that passes after you edited it shows your intent;
   it does not show that nothing else broke. Name each assertion you changed or deleted in the
   pull request.
5. For an accessibility rule, read the accessible name of the result. An `alt` that repeats text
   shown next to the image removes the violation and makes the page worse.

## Maintenance

**Upgrade Storybook.** All `storybook` and `@storybook/*` packages use one exact version in every
`package.json` that has them (`apps/storybook`, `apps/desktop`, `apps/web`, `apps/mobile`, `packages/ui`,
`packages/chat-ui`, `packages/panes`). `@storybook/react-native` has its own release line; use
its latest version for the same major. Change the versions, run `bun install`, then:

```bash
bun run test:stories
bun run build:storybook
bun run --cwd apps/mobile storybook-generate
```

Read the migration guide for a major version. `bunfig.toml` refuses a package that is younger
than three days.

**TypeScript.** Storybook 11 reads component props with `react-docgen` because the repository
uses TypeScript 7.0. It prints a warning at start. When the repository moves to TypeScript 7.1,
Storybook changes to its own reader and the warning stops. Storybook 12 removes `react-docgen`.

**Add a package to Storybook.** Add its story glob to `stories` in `main.ts`, add an `@source`
line to the correct surface stylesheet, add `@storybook/react-vite` and `storybook` to the
package's `devDependencies` (`apps/web` has them too). If it uses the desktop theme, add its title prefix to
`DESKTOP_TITLE_PREFIXES` in `surfaces/surface.ts`.

**Add a generated input.** If stories start to import another generated file, add its generator
to the `generate` script in `apps/storybook/package.json`.

**Slow test job.** The job takes about 10 seconds for 300 stories. If it grows past one minute,
run only the changed files on a pull request (`vitest run --changed origin/main`) and the full
set on `main`.

## Mobile

`apps/mobile` uses `@storybook/react-native`. Stories run inside the app on a simulator or device.

```bash
bun run --cwd apps/mobile storybook:ios
```

Config is in `apps/mobile/.rnstorybook`. Stories are `*.stories.tsx` files in `components/`,
`screens/` and `modules/`. These stories have no automated test. The story coverage check lists each
component folder without a story; one that cannot have a story goes in `MOBILE_NO_STORY_ALLOWED`
in `apps/storybook/storyCoverage/allowList.ts`, with the blocker.

`.rnstorybook/storybook.requires.ts` is generated and gitignored. After you add a story folder
to `main.ts`, run `bun run --cwd apps/mobile storybook-generate`.

Mobile stories follow the rules above, with these changes:

- Import from `@storybook/react-native`. Callbacks are `action("...")` from `storybook/actions`.
- Titles are `<area>/<Name>`: `ui`, `ai-elements`, `components`, `modules`, `auth`, `root`,
  `shared` (for `screens/(authenticated)/components`), `home`, `workspace`, `pull-request`, `pages`,
  `settings`, `voice`.
- The preview is dark and pads the story. Rows, cards and sheets that are as wide as the screen
  set `parameters: { fullBleed: true }`.
- A component that is a list (`FlatList` and the lists built on it) sets
  `parameters: { ownsScroll: true }`, so the preview does not put it in its ScrollView.
- Images are data URIs from `.rnstorybook/fixtures/images.ts`, never remote URLs.
- A component that needs the router, the auth session, tRPC or host data has no story. A sheet
  that renders `Stack.Screen` or `HeaderToolbar` needs the router: its story fails with "Couldn't
  find a navigation object", and Storybook stops changing stories until the app is reinstalled.

To open stories from a script, start Metro with a channel server and select a story over HTTP:

```bash
cd apps/mobile
STORYBOOK_ENABLED=true STORYBOOK_WS_HOST=localhost STORYBOOK_WS_PORT=7007 \
  bunx expo start --dev-client --port 8081
curl -s localhost:7007/index.json                       # every story id
curl -s -X POST localhost:7007/select-story-sync/ui-badge--default
xcrun simctl io booted screenshot badge.png
```

The two `STORYBOOK_WS_*` variables change the generated file. Run `storybook-generate` without
them when you are done.
