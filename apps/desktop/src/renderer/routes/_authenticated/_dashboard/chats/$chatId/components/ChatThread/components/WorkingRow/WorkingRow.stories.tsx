import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { liveWith, RUNNING, STATE, WAKING } from "./fixtures";
import { WorkingRow } from "./WorkingRow";

const meta = {
	component: WorkingRow,
	decorators: [
		(Story) => (
			<div className="w-[560px] bg-background py-4">
				<Story />
			</div>
		),
	],
	args: {
		state: STATE,
		live: liveWith(RUNNING),
		turn: RUNNING,
		isGroup: false,
		showsWork: false,
		onStop: fn(() => new Promise<void>(() => {})),
	},
} satisfies Meta<typeof WorkingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {};

export const Waking: Story = {
	args: { turn: WAKING, live: liveWith(WAKING) },
};

export const WorkShown: Story = { args: { showsWork: true } };

export const WithoutStop: Story = { args: { onStop: undefined } };

export const Stopping: Story = {
	play: async ({ canvasElement, args }) => {
		const stop = within(canvasElement).getByRole("button", {
			name: "Stop Trip",
		});
		await userEvent.click(stop);
		await expect(args.onStop).toHaveBeenCalledOnce();
		await expect(stop).toBeDisabled();
		await expect(stop).toHaveTextContent("Stopping…");
	},
};

export const StopFailed: Story = {
	args: { onStop: fn(() => Promise.reject(new Error("offline"))) },
	play: async ({ canvasElement }) => {
		const stop = within(canvasElement).getByRole("button", {
			name: "Stop Trip",
		});
		await userEvent.click(stop);
		await waitFor(() => expect(stop).toBeEnabled());
		await expect(stop).toHaveTextContent(/^Stop$/);
	},
};
