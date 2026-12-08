import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectBreaksAtSeparators,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { UNBROKEN_PATH } from "../../fixtures";
import { AskerLabel } from "./AskerLabel";

const meta = {
	component: AskerLabel,
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 640 }} data-testid="frame">
				<Story />
			</div>
		),
	],
	args: { name: "Explore" },
} satisfies Meta<typeof AskerLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Default: Story = {};

export const LongName: Story = {
	args: {
		name: "Release notes writer that reads every changed package and its history",
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

/** An unbroken name wraps inside the pane. */
export const UnbrokenName: Story = {
	args: { name: UNBROKEN_PATH },
	play: async ({ canvasElement }) => {
		expectSoundLayout(frame(canvasElement));
		expectBreaksAtSeparators(frame(canvasElement));
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: {
		name: "Release notes writer that reads every changed package and its history",
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};
