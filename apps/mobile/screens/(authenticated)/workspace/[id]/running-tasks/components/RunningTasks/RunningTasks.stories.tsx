import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { RunningTask } from "../../../utils/runningTasks";
import { RunningTasks } from "./RunningTasks";

const NOW = 1_780_412_400_000;

const task = (
	id: string,
	overrides: Partial<RunningTask> = {},
): RunningTask => ({
	id,
	kind: "process",
	name: "bun run dev",
	detail: undefined,
	startedAtMs: NOW - 20 * 60_000,
	canStop: true,
	nested: 0,
	...overrides,
});

const meta = {
	title: "workspace/RunningTasks",
	component: RunningTasks,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		now: NOW,
		onStop: async (taskId) => action("stop")(taskId),
		tasks: [
			task("dev-server"),
			task("explore", {
				kind: "subagent",
				name: "Explore",
				detail: "Reading packages/chat/src",
				startedAtMs: NOW - 45_000,
			}),
		],
	},
} satisfies Meta<typeof RunningTasks>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A shell command and a subagent, each with its age and a Stop button. */
export const Mixed: Story = {};

/** Stop was pressed and the host has not answered: the row dims. */
export const Stopping: Story = {
	args: {
		tasks: [task("dev-server")],
		onStop: () => new Promise(() => {}),
	},
};

/** The agent gives no way to stop this one. */
export const NotStoppable: Story = {
	args: { tasks: [task("dev-server", { canStop: false })] },
};

export const NestedSubagents: Story = {
	args: {
		tasks: [task("review", { kind: "subagent", name: "Review", nested: 3 })],
	},
};

export const LongName: Story = {
	args: {
		tasks: [
			task("long", {
				name: "bun test packages/trpc/src/router/workspace/workspace.test.ts --watch",
				detail:
					"Waiting for file changes in packages/trpc/src/router/workspace and its imports",
			}),
		],
	},
};
