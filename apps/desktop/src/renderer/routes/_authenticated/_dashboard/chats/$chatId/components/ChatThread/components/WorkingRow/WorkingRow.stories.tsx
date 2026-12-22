import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { LONG, liveWith, RUNNING, STATE, WAKING } from "./fixtures";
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
		onLoadOlderWork: fn(),
	},
} satisfies Meta<typeof WorkingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {};

export const Waking: Story = {
	args: { turn: WAKING, live: liveWith(WAKING) },
};

export const WorkShown: Story = { args: { showsWork: true } };

export const OlderWorkAsked: Story = {
	args: { turn: LONG, live: liveWith(LONG), showsWork: true },
	play: async ({ args }) => {
		await waitFor(() =>
			expect(args.onLoadOlderWork).toHaveBeenCalledWith("t1"),
		);
	},
};

const LOADING = {
	...LONG,
	stream: { ...LONG.stream, older: "loading" as const },
};

export const OlderWorkLoading: Story = {
	args: { turn: LOADING, live: liveWith(LOADING), showsWork: true },
};
