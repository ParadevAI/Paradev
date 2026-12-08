import type { Meta, StoryObj } from "@storybook/react-vite";
import { createRef } from "react";
import { expect, within } from "storybook/test";
import {
	expectInside,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/storyLayout";
import { DictationBar } from "./DictationBar";

const meta = {
	title: "Chat/DictationBar",
	component: DictationBar,
	decorators: [
		(Story) => (
			<div className="flex">
				<Story />
			</div>
		),
		paneOf(480),
	],
	args: {
		canvasRef: createRef<HTMLCanvasElement>(),
		seconds: 7,
		status: "recording",
	},
} satisfies Meta<typeof DictationBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Recording: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("0:07")).toBeVisible();
	},
};

export const LongRecording: Story = {
	args: { seconds: 754 },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("12:34")).toBeVisible();
	},
};

export const Transcribing: Story = { args: { status: "transcribing" } };

export const Narrow: Story = {
	decorators: [paneOf(NARROW_PANE / 2)],
	args: { status: "transcribing" },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, [within(pane).getByText("Transcribing…")]);
	},
};
