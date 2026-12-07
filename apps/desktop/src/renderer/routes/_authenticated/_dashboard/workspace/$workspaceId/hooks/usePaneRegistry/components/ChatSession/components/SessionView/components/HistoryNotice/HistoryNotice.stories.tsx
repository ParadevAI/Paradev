import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { HistoryNotice } from "./HistoryNotice";

const meta = {
	component: HistoryNotice,
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 640 }}>
				<Story />
			</div>
		),
	],
	args: { failed: true, onRetry: fn() },
} satisfies Meta<typeof HistoryNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

const notice = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("output") ?? canvasElement;

export const Failed: Story = {
	play: async ({ args, canvasElement }) => {
		await expectReachableByTab(
			within(canvasElement).getByRole("button", { name: "Retry" }),
			3,
		);
		await userEvent.keyboard("{Enter}");
		await expect(args.onRetry).toHaveBeenCalled();
	},
};

export const Retrying: Story = { args: { failed: false } };

export const NarrowFailed: Story = {
	parameters: { paneWidth: 320 },
	play: async ({ canvasElement }) => expectSoundLayout(notice(canvasElement)),
};

export const NarrowRetrying: Story = {
	parameters: { paneWidth: 320 },
	args: { failed: false },
	play: async ({ canvasElement }) => expectSoundLayout(notice(canvasElement)),
};
