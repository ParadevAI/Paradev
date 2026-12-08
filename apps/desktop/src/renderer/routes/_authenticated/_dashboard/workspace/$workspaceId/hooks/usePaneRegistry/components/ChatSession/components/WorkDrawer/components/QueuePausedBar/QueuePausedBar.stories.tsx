import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectReachableByTab,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { QueuePausedBar } from "./QueuePausedBar";

const meta = {
	component: QueuePausedBar,
	decorators: [
		(Story, { parameters }) => (
			<div
				className="rounded-t-2xl border bg-muted/40"
				data-testid="frame"
				style={{ width: parameters.paneWidth ?? 640 }}
			>
				<Story />
			</div>
		),
	],
	args: {
		actionable: true,
		reason: "interrupt",
		onClear: fn(),
		onResume: fn(),
	},
} satisfies Meta<typeof QueuePausedBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Interrupted: Story = {
	play: async ({ args, canvasElement }) => {
		await expectReachableByTab(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Resume" })),
			}),
			3,
		);
		await userEvent.keyboard("{Enter}");
		await expect(args.onResume).toHaveBeenCalled();
	},
};

export const UsageLimit: Story = { args: { reason: "limit" } };

export const Shutdown: Story = { args: { reason: "shutdown" } };

export const NotActionable: Story = { args: { actionable: false } };

/** Known bug: in a narrow pane the reason truncates to a few letters. */
export const Narrow: Story = {
	parameters: { paneWidth: 240 },
	args: { reason: "shutdown" },
	play: async ({ canvasElement }) => {
		expectInsideBox(frame(canvasElement));
		expectNoPageScroll();
	},
};
