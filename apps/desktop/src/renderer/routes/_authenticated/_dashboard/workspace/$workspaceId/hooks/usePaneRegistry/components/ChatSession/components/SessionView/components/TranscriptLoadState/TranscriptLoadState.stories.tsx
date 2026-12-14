import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, fn, userEvent, within } from "storybook/test";
import { TranscriptLoadState } from "./TranscriptLoadState";

const meta = {
	component: TranscriptLoadState,
	decorators: [
		(Story) => (
			<div className="relative h-80 w-[40rem]">
				<Story />
			</div>
		),
	],
	args: { empty: true, loading: true },
} satisfies Meta<typeof TranscriptLoadState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SlowLoad: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(
				i18n._(msg({ message: "Loading chat" })),
			),
		).toBeVisible();
	},
};

export const SlowLoadNarrow: Story = {
	decorators: [
		(Story) => (
			<div className="relative h-80 w-80">
				<Story />
			</div>
		),
	],
	play: SlowLoad.play,
};

/** Messages are already on screen, so nothing covers them. */
export const LoadingWithMessages: Story = {
	args: { empty: false },
};

/** The chat has been loading for a while and every attempt has failed. */
export const Stalled: Story = {
	args: { failing: true, onRetry: fn(), stalledAfterMs: 600 },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				i18n._(msg({ message: "This chat isn't answering" })),
			),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: i18n._(msg({ message: "Retry" })) }),
		);
		await expect(args.onRetry).toHaveBeenCalledOnce();
	},
};

/** Still loading, but the last attempt did not fail, so it is only slow. */
export const SlowButConnecting: Story = {
	args: { failing: false, onRetry: fn(), stalledAfterMs: 600 },
	play: SlowLoad.play,
};

export const Loaded: Story = {
	args: { loading: false },
};
