import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CellContext } from "@tanstack/react-table";
import type { ContextType } from "react";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { expect, within } from "storybook/test";
import type { TasksTableFeatures } from "../../tasksTableFeatures";
import type { TaskWithStatus } from "../../useTasksTable";
import { AssigneeCell } from "./AssigneeCell";

type Info = CellContext<TasksTableFeatures, TaskWithStatus, string | null>;

function cellFor(assignee: TaskWithStatus["assignee"]): Info {
	const task = { id: "task-1", assignee } as TaskWithStatus;
	return {
		row: { original: task },
		getValue: () => assignee?.id ?? null,
	} as unknown as Info;
}

const hostWorkspaces = {
	workspaces: [],
	isReady: true,
} as unknown as NonNullable<ContextType<typeof HostWorkspacesContext>>;

const meta = {
	component: AssigneeCell,
	decorators: [
		(Story) => (
			<HostWorkspacesContext.Provider value={hostWorkspaces}>
				<Story />
			</HostWorkspacesContext.Provider>
		),
	],
} satisfies Meta<typeof AssigneeCell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AssigneeWithoutPhoto: Story = {
	args: {
		info: cellFor({
			id: "user-kiet",
			name: "Kiet Ho",
			image: null,
		} as TaskWithStatus["assignee"]),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Kiet Ho");
	},
};

export const NoAssignee: Story = {
	args: { info: cellFor(null) },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("No assignee");
	},
};
