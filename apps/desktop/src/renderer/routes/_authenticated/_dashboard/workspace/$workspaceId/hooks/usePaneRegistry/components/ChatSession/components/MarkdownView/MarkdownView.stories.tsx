import type { Meta, StoryObj } from "@storybook/react-vite";
import { env } from "renderer/env.renderer";
import { withPierreWorkerPool } from "renderer/lib/storybook/withPierreWorkerPool";
import { expect, fn, waitFor, within } from "storybook/test";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import {
	expectInside,
	expectNoPageScroll,
	freezeTime,
	NARROW_PANE,
	paneOf,
	StoryTrpc,
	storyPane,
	WIDE_PANE,
	withAppTheme,
} from "../../utils/chatStoryKit";
import { withStoryRouter } from "../../utils/chatStoryKit/fixtures/storyRouter";
import { PAGE } from "../PageLinkCard/fixtures";
import { MarkdownView } from "./MarkdownView";

const WEB = env.NEXT_PUBLIC_WEB_URL.replace(/\/$/, "");
const PAGE_URL = `${WEB}/page/relay-reconnect-plan`;
const UNBROKEN = `sk_live_${"0123456789abcdef".repeat(12)}`;
const LONG_PATH =
	"packages/host-service/src/terminal/session/reconnect/strategies/exponentialBackoffWithJitterAndCeiling.ts";

const REPLY = `## Relay reconnect loop

The desktop app reconnects every few seconds because \`scheduleReconnect\` resets its delay on **every** close event. The fix is in \`src/relay/reconnect.ts:12\`.

\`\`\`ts
export function nextDelay(attempt: number): number {
	return Math.min(30_000, 500 * 2 ** attempt);
}
\`\`\`

| Suite | Tests | Result |
| --- | ---: | --- |
| \`packages/host-service\` | 412 | pass |
| \`apps/desktop\` | 1 038 | 2 failed |

See [the backoff notes](https://docs.example.com/relay/backoff) and https://github.com/example-org/relay/pull/482.`;

const WITH_PAGE = `I wrote the plan up as a page: ${PAGE_URL}

It lists each step and who owns it.`;

const STREAMING = `I am rewriting the retry loop:

\`\`\`ts
export async function withRetry<T>(run: () => Promise<T>) {
	for (let attempt = 0; attempt < 3; attempt++) {`;

const STRESS = `${"The relay closed the socket before the host answered, so the desktop app scheduled another attempt. ".repeat(4)}

${UNBROKEN}

The file is \`${LONG_PATH}:128\` and the link is https://docs.example.com/relay/backoff/${"exponential-backoff-with-jitter-".repeat(4)}ceiling.

\`\`\`txt
${UNBROKEN}
\`\`\`

| ${Array.from({ length: 8 }, (_, index) => `Column ${index + 1}`).join(" | ")} |
| ${Array.from({ length: 8 }, () => "---").join(" | ")} |
| ${Array.from({ length: 8 }, () => "a value that is wide").join(" | ")} |`;

const MANY_BLOCKS = Array.from(
	{ length: 30 },
	(_, index) => `Step ${index + 1}: run the suite again and read the result.`,
).join("\n\n");

const meta = {
	component: MarkdownView,
	decorators: [
		withAppTheme,
		paneOf(640),
		(Story) => (
			<ChatPaneActionsProvider openLink={fn(() => true)} openPage={fn()}>
				<StoryTrpc
					cloud={{
						"page.preview": () => ({
							status: "readable",
							preview: {
								id: "page-1",
								slug: "relay-reconnect-plan",
								url: PAGE_URL,
								createdBy: null,
								...PAGE,
							},
						}),
					}}
				>
					<Story />
				</StoryTrpc>
			</ChatPaneActionsProvider>
		),
		withStoryRouter,
		withPierreWorkerPool,
	],
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
	args: { text: REPLY, final: true },
} satisfies Meta<typeof MarkdownView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Reply: Story = {};

export const Empty: Story = { args: { text: "" } };

export const StreamingOpenFence: Story = {
	args: { text: STREAMING, final: false },
};

export const Fading: Story = { args: { fading: true } };

export const PageCard: Story = {
	args: { text: WITH_PAGE, pageCards: true },
	play: async ({ canvasElement }) => {
		const card = await within(canvasElement).findByRole("button", {
			name: /Relay reconnect plan/,
		});
		await waitFor(() => expect(card).toBeVisible());
	},
};

export const PageCardShownEarlier: Story = {
	args: {
		text: WITH_PAGE,
		pageCards: true,
		pagesShownEarlier: "relay-reconnect-plan",
	},
};

export const ManyBlocks: Story = { args: { text: MANY_BLOCKS } };

export const StressNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { text: STRESS },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, pane.querySelectorAll("p, p a, pre"));
		await expectNoPageScroll(canvasElement);
	},
};

export const StressWide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
	args: { text: STRESS },
};

export const WorkspaceScreenshots: Story = {
	args: {
		text: '**Before**\n\n[![Before](plans/local/before.png "Original screenshot")](https://example.com/preview)\n\n**After**\n\n![After](./plans/local/after.png)',
	},
	decorators: [
		(Story) => (
			<ChatPaneActionsProvider workspaceId="workspace">
				<StoryTrpc
					workspace={{
						"filesystem.readChatImage": () =>
							"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
					}}
				>
					<Story />
				</StoryTrpc>
			</ChatPaneActionsProvider>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const alt of ["Before", "After"]) {
			const image = await canvas.findByAltText(alt);
			if (alt === "Before") {
				await expect(image).toHaveAttribute("title", "Original screenshot");
				await expect(image.closest("a")).toHaveAttribute(
					"href",
					"https://example.com/preview",
				);
			}
			await waitFor(() =>
				expect((image as HTMLImageElement).naturalWidth).toBeGreaterThan(0),
			);
		}
	},
};

export const OlderHost: Story = {
	args: { text: "![Dashboard preview](plans/local/dashboard.png)" },
	decorators: [
		(Story) => (
			<ChatPaneActionsProvider workspaceId="workspace">
				<StoryTrpc
					workspace={{
						"filesystem.readChatImage": () => {
							throw new Error(
								"No procedure found on path filesystem.readChatImage",
							);
						},
					}}
				>
					<Story />
				</StoryTrpc>
			</ChatPaneActionsProvider>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Dashboard preview")).toBeVisible();
		await expect(canvas.queryByRole("img")).toBeNull();
	},
};
