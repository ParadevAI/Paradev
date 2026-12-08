import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectBreaksAtSeparators,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { LONG_TITLE, UNBROKEN_PATH } from "../../fixtures";
import { ApprovalReason } from "./ApprovalReason";

const meta = {
	component: ApprovalReason,
	decorators: [
		(Story, { parameters }) => (
			<div data-testid="pane" style={{ width: parameters.paneWidth ?? 640 }}>
				<Story />
			</div>
		),
	],
	args: {
		reason: "The file is outside the workspace and the agent wants to edit it.",
		unrestricted: false,
	},
} satisfies Meta<typeof ApprovalReason>;

export default meta;
type Story = StoryObj<typeof meta>;

const box = (canvasElement: HTMLElement) =>
	canvasElement.querySelector(".rounded-lg") ?? canvasElement;

export const Reason: Story = {};

export const FullAccessDefaultReason: Story = {
	args: { reason: undefined, unrestricted: true },
};

export const FullAccessWithReason: Story = {
	args: { unrestricted: true },
};

export const LongReason: Story = {
	args: { reason: `${LONG_TITLE}. ${LONG_TITLE}.`, unrestricted: true },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			box(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const UnbrokenReason: Story = {
	args: { reason: UNBROKEN_PATH },
	play: async ({ canvasElement }) => {
		expectSoundLayout(
			box(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		);
		expectBreaksAtSeparators(box(canvasElement).querySelector("p") as Element);
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: { reason: UNBROKEN_PATH, unrestricted: true },
	play: async ({ canvasElement }) => {
		expectSoundLayout(
			box(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		);
		expectBreaksAtSeparators(box(canvasElement).querySelector("p") as Element);
	},
};
