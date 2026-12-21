import type { Meta, StoryObj } from "@storybook/react-vite";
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
	},
} satisfies Meta<typeof WorkingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {};

export const Waking: Story = {
	args: { turn: WAKING, live: liveWith(WAKING) },
};

export const WorkShown: Story = { args: { showsWork: true } };
