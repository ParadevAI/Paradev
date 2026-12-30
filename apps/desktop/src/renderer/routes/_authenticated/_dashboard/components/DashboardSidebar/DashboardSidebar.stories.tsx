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
	GROUPED_PROJECTS,
	PINNED_WORKSPACE,
	PROJECT_GROUPS,
	PROJECTS,
	SESSION_CHILDREN,
	WEBHOOK_RETRIES,
} from "./fixtures";
import {
	dragWithMouse,
	expectWithinFrames,
	laneOrder,
} from "./storybook/dragWithMouse";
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
	args: { projects: GROUPED_PROJECTS, projectGroups: PROJECT_GROUPS },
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

function laneHeader(canvasElement: HTMLElement, label: string) {
	return within(canvasElement).getByRole("button", { name: label });
}

const top = (element: HTMLElement) => element.getBoundingClientRect().top;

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
		await expectWithinFrames(async () =>
			expect(canvas.getByText("Fix tax rounding on refunds")).toBeVisible(),
		);
		await waitFor(() => expect(laneOrder(canvasElement, LANES)).toEqual(LANES));
	},
};

export const DraggingAProjectOntoAnEmptySectionHeaderMovesItThere: Story = {
	args: { projects: GROUPED_PROJECTS, projectGroups: PROJECT_GROUPS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const section = canvas.getByText("Archive");
		await dragWithMouse(canvas.getByText("Billing service"), {
			ghostText: "Billing service",
			travel: (ghostTop) => top(section) - ghostTop,
		});
		await waitFor(() => {
			const project = top(canvas.getByText("Billing service"));
			expect(project).toBeGreaterThan(top(canvas.getByText("Archive")));
			expect(project).toBeLessThan(top(laneHeader(canvasElement, "Projects")));
		});
	},
};

export const DraggingTheFirstPinShowsTheTargetOnlyUnderThePointer: Story = {
	args: { pinnedWorkspaces: [] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = "Fix tax rounding on refunds";
		const pinTarget = () =>
			canvasElement.querySelector<HTMLElement>("[data-pin-drop-target]");
		await dragWithMouse(canvas.getByText(row), {
			ghostText: row,
			travel: (ghostTop) => {
				const target = pinTarget();
				if (!target) return 0;
				expect(target).toHaveAttribute("data-pin-drop-target", "idle");
				const rect = target.getBoundingClientRect();
				return rect.top + rect.height / 2 - 14 - ghostTop;
			},
			beforeDrop: async () => {
				await expect(pinTarget()).toHaveAttribute(
					"data-pin-drop-target",
					"over",
				);
				await expect(canvas.queryByText("Drop to pin")).not.toBeInTheDocument();
				fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
			},
		});
	},
};
