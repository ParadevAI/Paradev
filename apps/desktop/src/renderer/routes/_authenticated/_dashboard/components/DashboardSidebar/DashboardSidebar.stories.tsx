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

type LaneKey = "pinned" | "workspaces" | "sessions";

function laneBox(canvasElement: HTMLElement, lane: LaneKey): DOMRect {
	const element = canvasElement.querySelector(`[data-sidebar-lane="${lane}"]`);
	if (!element) throw new Error(`The ${lane} lane is not on the page.`);
	return element.getBoundingClientRect();
}

/** A pointer position inside a lane: 0 is its top edge and 1 its bottom edge. */
function pointInLane(canvasElement: HTMLElement, lane: LaneKey, part: number) {
	const box = laneBox(canvasElement, lane);
	return box.top + box.height * part;
}

const dropLine = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>("[data-lane-drop-line]");

const headerTops = (canvasElement: HTMLElement) =>
	LANES.map((label) => {
		const header = canvasElement.querySelector(`[aria-label="${label}"]`);
		return header ? Math.round(header.getBoundingClientRect().top) : null;
	});

const pressEscape = () =>
	fireEvent.keyDown(document, { key: "Escape", code: "Escape" });

export const DroppingALaneOnTheTopHalfOfAnotherPutsItBeforeThatLane: Story = {
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Pinned"), {
			ghostText: "Pinned",
			travel: (_ghostTop, pointerY) =>
				pointInLane(canvasElement, "sessions", 0.25) - pointerY,
			beforeDrop: async () => {
				const line = dropLine(canvasElement)?.getBoundingClientRect();
				await expect(line?.top).toBeGreaterThanOrEqual(
					laneBox(canvasElement, "workspaces").bottom,
				);
				await expect(line?.bottom).toBeLessThanOrEqual(
					laneBox(canvasElement, "sessions").top,
				);
			},
		});
		await waitFor(() =>
			expect(laneOrder(canvasElement, LANES)).toEqual([
				"Projects",
				"Pinned",
				"Sessions",
			]),
		);
		await expect(dropLine(canvasElement)).not.toBeInTheDocument();
	},
};

export const DroppingALaneOnTheBottomHalfOfAnotherPutsItAfterThatLane: Story = {
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Sessions"), {
			ghostText: "Sessions",
			travel: (_ghostTop, pointerY) =>
				pointInLane(canvasElement, "pinned", 0.75) - pointerY,
			beforeDrop: async () => {
				const line = dropLine(canvasElement)?.getBoundingClientRect();
				await expect(line?.top).toBeGreaterThanOrEqual(
					laneBox(canvasElement, "pinned").bottom,
				);
				await expect(line?.bottom).toBeLessThanOrEqual(
					laneBox(canvasElement, "workspaces").top,
				);
			},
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

export const NudgingALaneOntoTheNearHalfOfItsNeighbourChangesNothing: Story = {
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Projects"), {
			ghostText: "Projects",
			travel: (_ghostTop, pointerY) =>
				pointInLane(canvasElement, "pinned", 0.75) - pointerY,
			beforeDrop: async () => {
				await expect(dropLine(canvasElement)).not.toBeInTheDocument();
			},
		});
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", { name: "Projects" }),
			).toBeVisible(),
		);
		await expect(laneOrder(canvasElement, LANES)).toEqual(LANES);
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

export const EscapeDuringALaneDragKeepsTheOrder: Story = {
	play: async ({ canvasElement }) => {
		await dragWithMouse(laneHeader(canvasElement, "Sessions"), {
			ghostText: "Sessions",
			travel: (_ghostTop, pointerY) =>
				pointInLane(canvasElement, "pinned", 0.25) - pointerY,
			beforeDrop: async () => {
				await expect(dropLine(canvasElement)).toBeVisible();
				pressEscape();
				await waitFor(() =>
					expect(dropLine(canvasElement)).not.toBeInTheDocument(),
				);
			},
		});
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", { name: "Sessions" }),
			).toBeVisible(),
		);
		await expect(laneOrder(canvasElement, LANES)).toEqual(LANES);
	},
};

export const NoLaneFoldsOrMovesDuringALaneDrag: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const before = headerTops(canvasElement);
		await dragWithMouse(laneHeader(canvasElement, "Projects"), {
			ghostText: "Projects",
			travel: (_ghostTop, pointerY) =>
				pointInLane(canvasElement, "sessions", 0.75) - pointerY,
			beforeDrop: async () => {
				await expect(headerTops(canvasElement)).toEqual(before);
				await expect(
					canvas.getByText("Fix tax rounding on refunds"),
				).toBeVisible();
				await expect(
					canvas.getByText("Summarize the Tuesday incident"),
				).toBeVisible();
				pressEscape();
			},
		});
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
