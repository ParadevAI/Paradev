import type { Meta, StoryObj } from "@storybook/react-vite";
import type { LiveTurns, TaskActions } from "@superset/chats-sync";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ACTIVITY, LABELS, NOW, STATE, TASK_ID } from "./fixtures";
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

const LIVE: LiveTurns = { active: [], finished: [], quiet: [], failures: [] };

const addLabel = fn();
const taskLabels = fn((): typeof LABELS => []);

const meta = {
	component: TaskPanel,
	parameters: { panelWidth: 400 },
	decorators: [
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider
				answers={{
					"taskRecord.labels": taskLabels,
					"taskRecord.addLabel": addLabel,
					"taskLabel.list": () => LABELS,
				}}
			>
				<div
					className="h-[640px] bg-background"
					style={{ width: parameters.panelWidth }}
				>
					<Story />
				</div>
			</StoryCloudTrpcProvider>
		),
	],
	args: {
		state: STATE,
		task,
		taskActions,
		subscribe: () => () => {},
		live: LIVE,
		now: NOW,
		onDelete: fn(),
	},
	beforeEach: () => {
		taskLabels.mockReturnValue([]);
	},
} satisfies Meta<typeof TaskPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "More" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: "Delete task",
			}),
		);
		await expect(args.onDelete).toHaveBeenCalledOnce();
	},
};

export const AddALabel: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Labels" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("option", { name: /travel/ }),
		);
		await waitFor(() =>
			expect(addLabel).toHaveBeenCalledWith({
				taskId: TASK_ID,
				name: "travel",
			}),
		);
	},
};

export const NarrowestWithLabels: Story = {
	parameters: { panelWidth: 320 },
	beforeEach: () => {
		taskLabels.mockReturnValue(LABELS);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const labels = await canvas.findByRole("button", {
			name: "bookings travel +1",
		});
		const panel = canvas.getByRole("complementary").getBoundingClientRect();
		for (const chip of [canvas.getByRole("button", { name: "To do" }), labels])
			await expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(
				panel.right,
			);
	},
};
