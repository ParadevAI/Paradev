import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import {
	CUSTOM_LANES,
	PINNED_WORKSPACE,
	PROJECTS,
	SESSION_CHILDREN,
	WEBHOOK_RETRIES,
} from "./fixtures";
import { dragWithMouse, laneOrder } from "./storybook/dragWithMouse";
import { prepareSidebarStory } from "./storybook/prepareSidebarStory";
import { SidebarLanesStory } from "./storybook/SidebarLanesStory";

const meta = {
	component: SidebarLanesStory,
	beforeEach: prepareSidebarStory,
	args: {
		projects: PROJECTS,
		pinnedWorkspaces: [PINNED_WORKSPACE],
		sessionChildren: SESSION_CHILDREN,
		activeWorkspaceId: WEBHOOK_RETRIES.id,
		onSortModeChange: fn(),
		onHostFilterChange: fn(),
		onShowHiddenProject: fn(),
	},
} satisfies Meta<typeof SidebarLanesStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithUserSections: Story = {
	args: { customLanes: CUSTOM_LANES },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const clientWork = top(laneHeader(canvasElement, "Client work"));
		const internalTools = top(laneHeader(canvasElement, "Internal tools"));
		for (const row of [
			"Documentation site",
			"Fix tax rounding on refunds",
			"Compare usage-based pricing models",
		]) {
			const rowTop = top(canvas.getByText(row));
			await expect(rowTop).toBeGreaterThan(clientWork);
			await expect(rowTop).toBeLessThan(internalTools);
		}
		await expect(canvas.queryByText("Mobile app")).not.toBeInTheDocument();
		await expect(
			canvas.getByText("Drop projects, workspaces, or sessions here"),
		).toBeVisible();
	},
};

export const EveryProjectInASection: Story = {
	args: {
		customLanes: [
			{
				id: "lane-everything",
				name: "Everything",
				isCollapsed: false,
				itemKeys: PROJECTS.map((project) => `project:${project.id}`),
			},
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const projectsLane = top(laneHeader(canvasElement, "Projects"));
		await expect(top(canvas.getByText("No projects"))).toBeGreaterThan(
			projectsLane,
		);
	},
};

export const NoProjects: Story = {
	args: {
		projects: [],
		pinnedWorkspaces: [],
		sessionChildren: [],
		activeWorkspaceId: null,
	},
};

export const FilterWithMatches: Story = {
	args: { initialFilterQuery: "ledger" },
};

export const FilterWithNoMatch: Story = {
	args: { initialFilterQuery: "kubernetes" },
};

export const IconRail: Story = {
	args: { isCollapsed: true },
};

export const CollapsingAProjectHidesItsWorkspaces: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Redirect the old API reference"),
		).toBeVisible();
		await userEvent.click(canvas.getByText("Documentation site"));
		await waitFor(() =>
			expect(
				canvas.queryByText("Redirect the old API reference"),
			).not.toBeInTheDocument(),
		);
		await expect(canvas.getByText("Fix tax rounding on refunds")).toBeVisible();
	},
};

export const CollapsingTheSessionsLaneHidesItsRows: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Sessions" }));
		await waitFor(() =>
			expect(
				canvas.queryByText("Summarize the Tuesday incident"),
			).not.toBeInTheDocument(),
		);
		await expect(
			canvas.getByRole("button", { name: "New session" }),
		).toBeVisible();
	},
};

const LANES = ["Pinned", "Projects", "Sessions"];
const LANES_WITH_SECTIONS = [
	"Pinned",
	"Client work",
	"Internal tools",
	"Archive",
	"Projects",
	"Sessions",
];

function laneHeader(canvasElement: HTMLElement, label: string) {
	return within(canvasElement).getByRole("button", { name: label });
}

function top(element: HTMLElement) {
	return element.getBoundingClientRect().top;
}

/** The travel that puts the ghost in the gap under the first lane, which is folded to its header. */
function toGapUnderPinned(canvasElement: HTMLElement) {
	return (ghostTop: number) =>
		laneHeader(canvasElement, "Pinned").getBoundingClientRect().bottom +
		4 -
		ghostTop;
}

export const DraggingSessionsAboveProjectsPutsItUnderPinned: Story = {
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Sessions"), {
			ghostText: "Sessions",
			travel: (ghostTop) =>
				top(laneHeader(canvasElement, "Projects")) - 4 - ghostTop,
		});
		await waitFor(() =>
			expect(laneOrder(canvasElement, LANES)).toEqual([
				"Pinned",
				"Sessions",
				"Projects",
			]),
		);
	},
};

export const DraggingSessionsAbovePinnedPutsItFirst: Story = {
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Sessions"), {
			ghostText: "Sessions",
			travel: (ghostTop) =>
				top(laneHeader(canvasElement, "Pinned")) - 12 - ghostTop,
		});
		await waitFor(() =>
			expect(laneOrder(canvasElement, LANES)).toEqual([
				"Sessions",
				"Pinned",
				"Projects",
			]),
		);
	},
};

export const DraggingTheLastLaneLeavesNoGapAboveTheList: Story = {
	play: async ({ canvasElement }) => {
		const firstTop = () => top(laneHeader(canvasElement, "Pinned"));
		const atRest = firstTop();
		let foldedTop = atRest;
		await dragWithMouse(laneHeader(canvasElement, "Sessions"), {
			ghostText: "Sessions",
			travel: () => {
				foldedTop = firstTop();
				return 0;
			},
		});
		expect(foldedTop).toBe(atRest);
	},
};

export const PickingUpALaneAndReleasingItChangesNothing: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await dragWithMouse(laneHeader(canvasElement, "Projects"), {
			ghostText: "Projects",
			travel: () => 0,
		});
		await waitFor(() =>
			expect(canvas.getByText("Fix tax rounding on refunds")).toBeVisible(),
		);
		await waitFor(() => expect(laneOrder(canvasElement, LANES)).toEqual(LANES));
	},
};

export const DraggingAProjectOntoAnEmptySectionHeaderMovesItThere: Story = {
	args: { customLanes: CUSTOM_LANES },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const section = laneHeader(canvasElement, "Archive");
		await dragWithMouse(canvas.getByText("Billing service"), {
			ghostText: "Billing service",
			travel: (ghostTop) => top(section) - ghostTop,
		});
		await waitFor(() => {
			const project = top(canvas.getByText("Billing service"));
			expect(project).toBeGreaterThan(
				top(laneHeader(canvasElement, "Archive")),
			);
			expect(project).toBeLessThan(top(laneHeader(canvasElement, "Projects")));
		});
	},
};

export const DraggingAWorkspaceOntoASectionHeaderTakesItOutOfItsProject: Story =
	{
		args: { customLanes: CUSTOM_LANES },
		play: async ({ canvasElement }) => {
			const canvas = within(canvasElement);
			const row = "Retry failed invoice webhooks";
			await dragWithMouse(canvas.getByText(row), {
				ghostText: row,
				travel: (ghostTop) =>
					top(laneHeader(canvasElement, "Archive")) - ghostTop,
			});
			await waitFor(() => {
				const workspace = top(canvas.getByText(row));
				expect(workspace).toBeGreaterThan(
					top(laneHeader(canvasElement, "Archive")),
				);
				expect(workspace).toBeLessThan(
					top(laneHeader(canvasElement, "Projects")),
				);
			});
			await expect(canvas.getByText("Billing service")).toBeVisible();
		},
	};

export const DraggingTheLastLaneUnderTheFirstPutsItSecond: Story = {
	args: { customLanes: CUSTOM_LANES },
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Sessions"), {
			ghostText: "Sessions",
			travel: toGapUnderPinned(canvasElement),
		});
		await waitFor(() =>
			expect(laneOrder(canvasElement, LANES_WITH_SECTIONS)).toEqual([
				"Pinned",
				"Sessions",
				"Client work",
				"Internal tools",
				"Archive",
				"Projects",
			]),
		);
	},
};

export const DraggingASectionUnderTheFirstLanePutsItSecond: Story = {
	args: { customLanes: CUSTOM_LANES },
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Archive"), {
			ghostText: "Archive",
			travel: toGapUnderPinned(canvasElement),
		});
		await waitFor(() =>
			expect(laneOrder(canvasElement, LANES_WITH_SECTIONS)).toEqual([
				"Pinned",
				"Archive",
				"Client work",
				"Internal tools",
				"Projects",
				"Sessions",
			]),
		);
	},
};

export const DraggingASectionBelowSessionsPutsItLast: Story = {
	args: { customLanes: CUSTOM_LANES },
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Client work"), {
			ghostText: "Client work",
			travel: (ghostTop) =>
				laneHeader(canvasElement, "Sessions").getBoundingClientRect().bottom +
				4 -
				ghostTop,
		});
		await waitFor(() =>
			expect(laneOrder(canvasElement, LANES_WITH_SECTIONS)).toEqual([
				"Pinned",
				"Internal tools",
				"Archive",
				"Projects",
				"Sessions",
				"Client work",
			]),
		);
	},
};

export const DraggingTheFirstPinShowsTheTargetOnlyUnderThePointer: Story = {
	args: { pinnedWorkspaces: [] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = "Summarize the Tuesday incident";
		const pinTarget = () =>
			canvasElement.querySelector<HTMLElement>("[data-pin-drop-target]");
		await dragWithMouse(canvas.getByText(row), {
			ghostText: row,
			travel: (ghostTop) => {
				const target = pinTarget();
				if (!target) return 0;
				const rect = target.getBoundingClientRect();
				return rect.top + rect.height / 2 - 14 - ghostTop;
			},
			beforeDrop: async () => {
				await expect(pinTarget()).toHaveAttribute(
					"data-pin-drop-target",
					"over",
				);
				await expect(canvas.queryByText("Drop to pin")).not.toBeInTheDocument();
				// The story frame cannot write a pin, so the drag is cancelled.
				fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
			},
		});
	},
};
