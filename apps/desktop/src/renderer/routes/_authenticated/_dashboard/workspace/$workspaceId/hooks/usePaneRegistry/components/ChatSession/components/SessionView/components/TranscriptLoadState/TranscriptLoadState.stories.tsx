import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expect, within } from "storybook/test";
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

export const Loaded: Story = {
	args: { loading: false },
};
