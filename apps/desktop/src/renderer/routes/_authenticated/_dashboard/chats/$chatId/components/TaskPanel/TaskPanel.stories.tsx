import type { Meta, StoryObj } from "@storybook/react-vite";
import type { LiveTurns, TaskActions } from "@superset/chats-sync";
import type { ComponentProps, RefObject } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ACTIVITY, NOW, STATE, TASK_ID } from "./fixtures";
import {
	DEFAULT_TASK_PANEL_WIDTH,
	MAX_TASK_PANEL_WIDTH,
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

const LIVE: LiveTurns = { active: [], finished: [], quiet: [], outcomes: [] };

const ROW: RefObject<HTMLElement | null> = { current: null };

const inRow =
	(rowWidth: number) => (args: ComponentProps<typeof TaskPanel>) => (
		<div
			ref={(node) => {
				ROW.current = node;
			}}
			className="flex h-[640px] bg-background"
			style={{ width: rowWidth }}
		>
			<div className="min-w-0 flex-1" />
			<TaskPanel {...args} containerRef={ROW} />
		</div>
	);

const meta = {
	component: TaskPanel,
	render: inRow(960),
	args: {
		state: STATE,
		task,
		taskActions,
		subscribe: () => () => {},
		live: LIVE,
		now: NOW,
		onBack: fn(),
		onClose: fn(),
		containerRef: { current: null },
	},
	beforeEach: () => {
		useTaskPanelWidthStore.setState({ width: DEFAULT_TASK_PANEL_WIDTH });
	},
} satisfies Meta<typeof TaskPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Tasks" }),
		);
		await expect(args.onBack).toHaveBeenCalledOnce();
		await expect(args.onClose).not.toHaveBeenCalled();
	},
};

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

export const WidestWidthInSmallWindow: Story = {
	render: inRow(760),
	beforeEach: () => {
		useTaskPanelWidthStore.setState({ width: MAX_TASK_PANEL_WIDTH });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const handle = canvas.getByRole("separator");
		await waitFor(() =>
			expect(handle.getAttribute("aria-valuenow")).toBe("440"),
		);
		await expect(
			canvas.getByRole("complementary").getBoundingClientRect().width,
		).toBeLessThanOrEqual(440);
	},
};
