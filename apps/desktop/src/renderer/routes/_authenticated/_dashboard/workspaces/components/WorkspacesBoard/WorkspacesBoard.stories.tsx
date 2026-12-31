import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expectNoPageScroll } from "renderer/lib/storybook/layoutChecks";
import { useWorkspacesFilterStore as store } from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import { expect, within } from "storybook/test";
import {
	checksFailedCloudWorkspace,
	checksRunningWorkspace,
	failedSandboxSession,
	finishedWorkspace,
	idleWorkspace,
	liveWorkspaces,
	mainCheckout,
	manyWorkingWorkspaces,
	mergedWorkspace,
	NOW,
	needsPermissionWorkspace,
	provisioningSession,
	workingWorkspace,
} from "./fixtures";
import { boardStoryFrame } from "./storybook/boardStoryFrame";
import { WorkspacesBoard } from "./WorkspacesBoard";

const meta = {
	component: WorkspacesBoard,
	args: {
		workspaces: liveWorkspaces,
		isReady: true,
		statusFilters: [],
		showProject: true,
	},
	beforeEach: () => {
		const restoreTime = freezeTime(NOW);
		const resetFilters = () => store.setState(store.getInitialState());
		resetFilters();
		return () => {
			restoreTime();
			resetFilters();
		};
	},
	decorators: [
		(Story) => (
			<div className="flex h-[calc(100vh-3rem)] flex-col">
				<Story />
			</div>
		),
		boardStoryFrame,
	],
} satisfies Meta<typeof WorkspacesBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

function cardNames(canvasElement: HTMLElement, names: string[]) {
	return within(canvasElement)
		.getAllByRole("button")
		.map((card) => names.find((name) => within(card).queryByText(name)));
}

export const EveryColumn: Story = {
	args: { workspaces: [mergedWorkspace, ...liveWorkspaces] },
	play: async ({ canvasElement, args }) => {
		await expect(
			cardNames(
				canvasElement,
				args.workspaces.map((workspace) => workspace.name),
			),
		).toEqual(
			[
				idleWorkspace,
				mainCheckout,
				provisioningSession,
				workingWorkspace,
				needsPermissionWorkspace,
				failedSandboxSession,
				finishedWorkspace,
				checksRunningWorkspace,
				checksFailedCloudWorkspace,
				mergedWorkspace,
			].map((workspace) => workspace.name),
		);
		expectNoPageScroll();
		await expect(
			within(canvasElement).getAllByText(idleWorkspace.projectName ?? "")[0],
		).toBeVisible();
	},
};

export const EmptyColumns: Story = {
	args: {
		workspaces: [idleWorkspace, workingWorkspace, needsPermissionWorkspace],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText("Merged")).toBeNull();
		const lastLane = canvas.getByText("In review").getBoundingClientRect();
		await expect(lastLane.right).toBeLessThanOrEqual(
			canvasElement.getBoundingClientRect().right,
		);
		await expect(
			canvas.getByText("Search projects").getBoundingClientRect().width,
		).toBeGreaterThan(200);
	},
};

export const FilteredToOneProject: Story = {
	args: {
		workspaces: [idleWorkspace, needsPermissionWorkspace],
		showProject: false,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByText(idleWorkspace.projectName ?? ""),
		).toBeNull();
	},
};

export const FilteredByStatus: Story = {
	args: {
		workspaces: [needsPermissionWorkspace, finishedWorkspace],
		statusFilters: ["attention", "finished"],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Needs attention")).toBeVisible();
		await expect(canvas.queryByText("Working")).toBeNull();
	},
};

const fourRuns = manyWorkingWorkspaces.slice(0, 4);

export const OrderedByName: Story = {
	args: { workspaces: fourRuns },
	beforeEach: () => {
		store.setState({ orderBy: "name" });
	},
	play: async ({ canvasElement }) => {
		const names = fourRuns.map((workspace) => workspace.name);
		await expect(cardNames(canvasElement, names)).toEqual(
			names.toSorted((a, b) => a.localeCompare(b)),
		);
	},
};

export const NoWorkspaces: Story = {
	args: { workspaces: [] },
};

export const Loading: Story = {
	args: { workspaces: [], isReady: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByText("No workspaces yet"),
		).toBeNull();
	},
};
