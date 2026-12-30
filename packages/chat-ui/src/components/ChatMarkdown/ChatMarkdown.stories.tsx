import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";
import { ChatMarkdown } from "./ChatMarkdown";
import { ChatTable } from "./components/ChatTable";

const AGENT_REPLY = `## Relay reconnect loop

The desktop app reconnects every few seconds because \`scheduleReconnect\` resets its delay on **every** close event, so the backoff never grows.

### What I changed

1. Kept the attempt count across close events in \`packages/host-service/src/relay/reconnect.ts\`.
2. Capped the delay at 30 seconds and added jitter.
3. Added a regression test that passes the clock in, so it runs in a few milliseconds.

\`\`\`ts
export function nextDelay(attempt: number, jitter: number): number {
	const base = Math.min(30_000, 500 * 2 ** attempt);
	return Math.round(base * (0.5 + jitter / 2));
}
\`\`\`

> The old code path stays for hosts older than 1.24, which still send the legacy close code.

- [x] Typecheck
- [x] \`bun test packages/host-service\`
- [ ] Verify against a real relay

See the [backoff notes](https://docs.paradev.com/relay/backoff) for the numbers.

---

#### Follow-ups

- Report the attempt count to PostHog.
- Remove the legacy path after the next stable release.`;

const TEST_RESULTS = `Three suites ran on this branch:

| Suite | Tests | Duration | Result |
| --- | ---: | ---: | --- |
| \`packages/chat-ui\` | 214 | 1.8 s | pass |
| \`packages/host-service\` | 412 | 6.4 s | pass |
| \`apps/desktop\` | 1 038 | 21.7 s | 2 failed |

Both failures are in \`animation-guard\`.`;

const WIDE_TABLE = `| File | Before | After | Change | Reason | Owner | Reviewed |
| --- | --- | --- | --- | --- | --- | --- |
| \`apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/ChatSession.tsx\` | 1 204 lines | 866 lines | -338 | Split the composer into its own component | desktop | yes |
| \`packages/chat-ui/src/components/PromptInput/components/ComposerBody/ComposerBody.tsx\` | 0 lines | 412 lines | +412 | New home of the composer body | chat-ui | yes |

Full diff: https://github.com/ParadevAI/Paradev/compare/main...composer-split-into-chat-ui-with-a-very-long-branch-name-that-must-wrap`;

const STREAMING_FENCE = `I am rewriting the retry loop with exponential backoff:

\`\`\`ts
export async function withRetry<T>(run: () => Promise<T>, attempts = 3) {
	for (let attempt = 0; attempt < attempts; attempt++) {
		try {
			return await run();`;

const STREAMING_EMPHASIS = `The fix is in the reconnect timer, and it is **not a change to the relay protocol`;

const STREAMING_LINK = `The flag is read in \`useFeatureFlag\`; details are in [the rollout doc](https://docs.paradev.com/flags/roll`;

const LITERAL_MARKS = `The glob is src/**/*.test.ts and the kwargs are passed as **options.

Multiply the width by 2 * the device pixel ratio.`;

const FOLLOW_UP_LIST = `Steps 1 to 3 are done.

**Follow-ups**
4. Delete the feature flag.
5. Remove the fallback renderer.
6. Update \`docs/storybook.md\`.`;

const HEADINGS = `# Release 1.24.0

## Desktop

### Chat

#### Composer

##### Known issues

###### Internal notes

Each level has its own size and spacing.`;

const meta = {
	title: "Chat/ChatMarkdown",
	component: ChatMarkdown,
	args: { children: AGENT_REPLY, complete: true },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ChatMarkdown>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AgentReply: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Relay reconnect loop" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "backoff notes" }),
		).toHaveAttribute("target", "_blank");
		const checkboxes = canvas.getAllByRole("checkbox");
		await expect(checkboxes).toHaveLength(3);
		const dark = canvasElement.closest(".dark") !== null;
		await expect(getComputedStyle(checkboxes[0] as Element).colorScheme).toBe(
			dark ? "dark" : "normal",
		);
	},
};

export const HeadingLevels: Story = {
	args: { children: HEADINGS },
};

export const Table: Story = {
	args: { children: TEST_RESULTS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryAllByRole("button")).toHaveLength(0);
		for (const cell of [
			canvas.getByRole("columnheader", { name: "Tests" }),
			canvas.getByRole("cell", { name: "214" }),
		]) {
			await expect(cell).toHaveStyle({ textAlign: "right" });
		}
	},
};

export const TableWithCopyActions: Story = {
	args: { children: TEST_RESULTS, components: { table: ChatTable } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const copy = canvas.getByRole("button", { name: "Copy table" });
		if (
			matchMedia(
				"(hover: hover) and (pointer: fine) and (not (any-pointer: coarse))",
			).matches
		) {
			await expect(copy).not.toBeVisible();
		}
		await userEvent.tab();
		await expect(copy).toHaveFocus();
		await expect(copy).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Choose copy format" }),
		).toBeVisible();
	},
};

export const TableCopied: Story = {
	args: { children: TEST_RESULTS, components: { table: ChatTable } },
	play: async ({ canvasElement }) => {
		const writeText = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Choose copy format" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: "Copy as CSV",
			}),
		);
		await expect(
			await canvas.findByRole("button", { name: "Copied" }),
		).toBeVisible();
		await expect(writeText).toHaveBeenCalledWith(
			expect.stringContaining("packages/host-service,412,6.4 s,pass"),
		);
	},
};

export const TableCopyFailed: Story = {
	args: { children: TEST_RESULTS, components: { table: ChatTable } },
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "write").mockRejectedValue(new Error("Denied"));
		spyOn(navigator.clipboard, "writeText").mockRejectedValue(
			new DOMException("Write permission denied.", "NotAllowedError"),
		);
		spyOn(console, "error").mockImplementation(() => {});
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Copy table" }));
		await expect(
			await canvas.findByRole("button", { name: "Copy failed" }),
		).toBeVisible();
	},
};

export const WideTableAndLongUrl: Story = {
	args: { children: WIDE_TABLE },
	play: async ({ canvasElement }) => {
		const scroller = within(canvasElement).getByRole("table").parentElement;
		await expect(scroller?.scrollWidth).toBeGreaterThan(
			scroller?.clientWidth ?? 0,
		);
		await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(
			canvasElement.clientWidth,
		);
	},
};

export const StreamingOpenFence: Story = {
	args: { children: STREAMING_FENCE, complete: false },
	play: async ({ canvasElement }) => {
		const code = await within(canvasElement).findByText(/withRetry/);
		await expect(
			code.closest('[data-streamdown="code-block"]'),
		).toHaveAttribute("data-incomplete", "true");
	},
};

export const StreamingUnclosedEmphasis: Story = {
	args: { children: STREAMING_EMPHASIS, complete: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("not a change to the relay protocol"),
		).not.toHaveTextContent("**");
	},
};

export const StreamingHalfWrittenLink: Story = {
	args: { children: STREAMING_LINK, complete: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/the rollout doc/)).toBeVisible();
		await expect(canvas.queryByRole("link")).toBeNull();
	},
};

export const CompleteKeepsLiteralMarks: Story = {
	args: { children: LITERAL_MARKS, complete: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/passed as \*\*options\./),
		).toBeVisible();
	},
};

export const ListThatDoesNotStartAtOne: Story = {
	args: { children: FOLLOW_UP_LIST },
	play: async ({ canvasElement }) => {
		const list = within(canvasElement).getByRole("list");
		await expect(list).toHaveAttribute("start", "4");
		await expect(within(list).getAllByRole("listitem")).toHaveLength(3);
	},
};
