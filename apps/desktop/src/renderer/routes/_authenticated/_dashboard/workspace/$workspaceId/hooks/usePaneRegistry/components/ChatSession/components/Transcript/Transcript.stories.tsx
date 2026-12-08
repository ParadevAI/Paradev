import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { TranscriptStage } from "./fixtureProviders";
import {
	emptyChat,
	everyKindChat,
	longChat,
	outboxEntry,
	shortChat,
	streamingChat,
	stressChat,
} from "./fixtures";
import { hasPageScrollX, layoutProblems } from "./layoutChecks";

const meta = {
	component: TranscriptStage,
	args: { snapshot: shortChat().snapshot() },
} satisfies Meta<typeof TranscriptStage>;

export default meta;
type Story = StoryObj<typeof meta>;

function messages(canvasElement: HTMLElement) {
	return within(canvasElement).getByRole("region", { name: "Messages" });
}

async function expectCleanLayout(canvasElement: HTMLElement, lastText: RegExp) {
	const viewport = await waitFor(() => messages(canvasElement));
	await within(viewport).findByText(lastText);
	await waitFor(() => expect(layoutProblems(viewport)).toEqual([]));
	expect(hasPageScrollX()).toBe(false);
}

export const Empty: Story = {
	args: { snapshot: emptyChat().snapshot() },
};

export const Short: Story = {
	play: async ({ canvasElement }) =>
		expectCleanLayout(canvasElement, /follows the system theme/),
};

const EVERY_KIND_ARGS = {
	snapshot: everyKindChat().snapshot(),
	outbox: [
		outboxEntry("Then tag a release.", "inflight", "outbox-sending"),
		outboxEntry("And write the changelog entry.", "failed", "outbox-failed"),
	],
	height: 2400,
};

export const EveryItemKind: Story = {
	args: EVERY_KIND_ARGS,
	play: async ({ canvasElement }) =>
		expectCleanLayout(canvasElement, /write the changelog entry/),
};

/**
 * Shows two bugs at 320 px: the approval buttons leave the card, and the
 * answered question squeezes each answer to a word or two per line.
 */
export const EveryItemKindNarrow: Story = {
	args: { ...EVERY_KIND_ARGS, width: 320 },
};

export const EveryItemKindWide: Story = {
	args: { ...EVERY_KIND_ARGS, width: 1240 },
	play: async ({ canvasElement }) =>
		expectCleanLayout(canvasElement, /write the changelog entry/),
};

export const PendingApprovalByKeyboard: Story = {
	args: EVERY_KIND_ARGS,
	play: async ({ canvasElement }) => {
		const allow = await within(canvasElement).findByRole("button", {
			name: "Allow",
		});
		allow.focus();
		await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
		await expect(
			within(canvasElement).getByRole("button", { name: "Allow for session" }),
		).toHaveFocus();
	},
};

/** The overlay steps through every image in the chat and gives focus back on close. */
export const ImageGallery: Story = {
	args: EVERY_KIND_ARGS,
	play: async ({ canvasElement }) => {
		const thumbnail = await within(canvasElement).findByRole("button", {
			name: "Preview settings-narrow.svg",
		});
		await userEvent.click(thumbnail);
		const body = within(document.body);
		const dialog = await body.findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(within(dialog).getByText("1 of 2")).toBeVisible();
		await userEvent.keyboard("{ArrowRight}");
		await waitFor(() =>
			expect(within(dialog).getByText("2 of 2")).toBeVisible(),
		);
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", {
					name: "Preview settings-wide.svg",
				}),
			).toHaveFocus(),
		);
	},
};

export const Streaming: Story = {
	args: { snapshot: streamingChat().snapshot() },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(/reloads the store and/),
		).toBeVisible();
		await expectCleanLayout(canvasElement, /reloads the store and/);
	},
};

/** 520 items: only the newest rows mount, the older ones wait behind a spacer. */
export const LongChat: Story = {
	args: { snapshot: longChat().snapshot(), hasOlder: true },
	play: async ({ canvasElement }) => {
		const viewport = await waitFor(() => messages(canvasElement));
		await waitFor(() =>
			expect(within(viewport).getByText(/Step 130:/)).toBeVisible(),
		);
		expect(within(viewport).queryByText(/Step 1:/)).toBeNull();
		const spacer = viewport.querySelector<HTMLElement>(
			':scope > div[aria-hidden="true"]',
		);
		expect(spacer?.offsetHeight).toBeGreaterThan(0);
	},
};

/** Shows a bug: an unbroken path in a plan entry runs out of the plan card. */
export const StressText: Story = {
	args: { snapshot: stressChat().snapshot(), height: 2400 },
};

export const StressTextNarrow: Story = {
	args: { ...StressText.args, width: 320 },
};
