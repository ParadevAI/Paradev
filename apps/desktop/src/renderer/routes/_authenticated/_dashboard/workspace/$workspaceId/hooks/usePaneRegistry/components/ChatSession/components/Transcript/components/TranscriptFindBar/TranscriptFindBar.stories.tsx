import type { Meta, StoryObj } from "@storybook/react-vite";
import { createRef } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	NARROW_PANE_PX,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { TranscriptFindBar } from "./TranscriptFindBar";

const meta = {
	component: TranscriptFindBar,
	args: {
		isOpen: true,
		query: "checkout",
		matchCount: 12,
		currentIndex: 2,
		loading: false,
		inputRef: createRef<HTMLInputElement>(),
		onQueryChange: fn(),
		onNext: fn(),
		onPrevious: fn(),
		onClose: fn(),
	},
	decorators: [
		(Story, { parameters }) => (
			<div
				className="relative h-40 rounded border border-border"
				data-story-pane=""
				style={{ width: parameters.paneWidth ?? 640 }}
			>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof TranscriptFindBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithMatches: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("3 of 12")).toBeVisible();
	},
};

/** Enter steps to the next match, Shift+Enter back, and Esc closes. */
export const KeyboardSteps: Story = {
	args: {
		inputRef: createRef<HTMLInputElement>(),
		onNext: fn(),
		onPrevious: fn(),
		onClose: fn(),
	},
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByPlaceholderText("Find");
		await expect(input).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onNext).toHaveBeenCalledTimes(1);
		await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
		await expect(args.onPrevious).toHaveBeenCalledTimes(1);
		await userEvent.keyboard("{Escape}");
		await expect(args.onClose).toHaveBeenCalledTimes(1);
	},
};

export const Empty: Story = {
	args: { query: "", matchCount: 0, currentIndex: -1 },
};

export const NoResults: Story = {
	args: { query: "invoice", matchCount: 0, currentIndex: -1 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("No results")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Next (Enter)" }),
		).toBeDisabled();
	},
};

export const Loading: Story = {
	args: { query: "invoice", matchCount: 0, currentIndex: -1, loading: true },
};

export const LoadingWithMatches: Story = {
	args: { matchCount: 3, currentIndex: 0, loading: true },
};

export const Closed: Story = { args: { isOpen: false } };

export const ManyMatchesNarrow: Story = {
	args: {
		query: "a very long search phrase that the user pasted from a stack trace",
		matchCount: 12_480,
		currentIndex: 12_479,
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		expectContentInside(pane);
		await expect(
			within(pane).getByRole("button", { name: "Close (Esc)" }),
		).toBeVisible();
		expectNoPageScroll();
	},
};

export const Wide: Story = { parameters: { paneWidth: WIDE_PANE_PX } };
