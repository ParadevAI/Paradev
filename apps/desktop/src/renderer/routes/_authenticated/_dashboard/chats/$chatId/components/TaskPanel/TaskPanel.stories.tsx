import type { Meta, StoryObj } from "@storybook/react-vite";
import type { LiveTurns, TaskActions } from "@superset/chats-sync";
import { expect, fn, within } from "storybook/test";
import { ACTIVITY, NOW, STATE, TASK_ID } from "./fixtures";
import {
	DEFAULT_TASK_PANEL_WIDTH,
	MIN_TASK_PANEL_WIDTH,
	useTaskPanelWidthStore,
} from "./stores/taskPanelWidthStore";
import { TaskPanel } from "./TaskPanel";

const task = STATE.tasks.find((candidate) => candidate.id === TASK_ID);
if (!task) throw new Error("The fixture has no task");

const taskActions = {
	update: fn(async () => true),
	start: fn(async () => true),
	remove: fn(async () => true),
	comment: fn(async () => null),
	activity: fn(async () => ACTIVITY),
} as unknown as TaskActions;

const LIVE: LiveTurns = { active: [], finished: [], quiet: [] };

const meta = {
	component: TaskPanel,
	decorators: [
		(Story) => (
			<div className="flex h-[640px] w-[960px] bg-background">
				<div className="min-w-0 flex-1" />
				<Story />
			</div>
		),
	],
	args: {
		state: STATE,
		task,
		taskActions,
		subscribe: () => () => {},
		live: LIVE,
		now: NOW,
		onBack: fn(),
		onClose: fn(),
	},
	beforeEach: () => {
		useTaskPanelWidthStore.setState({ width: DEFAULT_TASK_PANEL_WIDTH });
	},
} satisfies Meta<typeof TaskPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NarrowestWidth: Story = {
	beforeEach: () => {
		useTaskPanelWidthStore.setState({ width: MIN_TASK_PANEL_WIDTH });
	},
	play: async ({ canvasElement }) => {
		const status = within(canvasElement).getByRole("button", {
			name: "To do",
		});
		const label = document.createRange();
		label.selectNodeContents(status.lastChild ?? status);
		await expect(label.getClientRects()).toHaveLength(1);
		await expect(status.scrollWidth).toBeLessThanOrEqual(status.clientWidth);
	},
};
