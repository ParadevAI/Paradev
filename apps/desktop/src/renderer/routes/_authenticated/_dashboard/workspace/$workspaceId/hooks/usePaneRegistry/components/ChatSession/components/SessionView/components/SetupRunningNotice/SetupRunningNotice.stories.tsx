import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, within } from "storybook/test";
import { WorkDrawer } from "../../../WorkDrawer";
import { PROMPTS, queueOf } from "../../../WorkDrawer/fixtures";
import { SetupRunningNotice } from "./SetupRunningNotice";

const meta = {
	component: SetupRunningNotice,
	decorators: [
		(Story, { parameters }) => (
			<div data-testid="pane" style={{ width: parameters.paneWidth ?? 720 }}>
				<WorkDrawer onExit={fn()} queue={parameters.queue} status={<Story />} />
				<div className="px-6 pt-1">
					<div className="h-14 rounded-2xl bg-card ring-1 ring-border" />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof SetupRunningNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

const expectInsidePane = async (canvasElement: HTMLElement) =>
	expectSoundLayout(
		canvasElement.querySelector("[data-work-drawer]") ?? canvasElement,
		canvasElement.querySelector("[data-testid=pane]"),
	);

export const AboveComposer: Story = {
	play: async ({ canvasElement }) => expectInsidePane(canvasElement),
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	play: async ({ canvasElement }) => expectInsidePane(canvasElement),
};

export const WithQueuedPrompts: Story = {
	parameters: { queue: queueOf(PROMPTS) },
	play: async ({ canvasElement }) => {
		await expectInsidePane(canvasElement);
		await expect(within(canvasElement).getAllByRole("option").length).toBe(
			PROMPTS.length,
		);
	},
};

export const WithQueuePausedByLimit: Story = {
	parameters: {
		queue: queueOf(PROMPTS, { paused: true, pausedByLimit: true }),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Queue paused by the usage limit"),
		).toBeVisible();
	},
};
