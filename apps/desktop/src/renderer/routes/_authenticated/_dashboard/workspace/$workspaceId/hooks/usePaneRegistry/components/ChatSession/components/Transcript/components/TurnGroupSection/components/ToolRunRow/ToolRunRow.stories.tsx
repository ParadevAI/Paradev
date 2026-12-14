import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Item, Reasoning, ToolCall } from "@superset/chat/protocol";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	freezeNow,
	LONG_SENTENCE,
	LONG_WORD,
	STARTED_MS,
	subagentCall,
	TASK_CHILDREN,
	TOOLS,
	taskCall,
	toolCall,
} from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../../../ToolCallRow/storyChecks";
import { withNestedItems } from "../../../ToolCallRow/storyProviders";
import { ToolRunRow } from "./ToolRunRow";

const thinking: Reasoning = {
	id: "run-thinking",
	kind: "reasoning",
	startedAtMs: STARTED_MS,
	text: "The cart test fails on rounding, so read the helper first.",
};

function run(items: ToolCall[], steps: Item[] = items) {
	return {
		items,
		steps,
		stepTexts: steps.map((step) =>
			step.kind === "reasoning" ? (step as Reasoning).text : "",
		),
	};
}

const SETTLED = [TOOLS.read, TOOLS.search, TOOLS.edited, TOOLS.command];

const meta = {
	component: ToolRunRow,
	decorators: [paneDecorator, withNestedItems([])],
	beforeEach: () => freezeNow(),
	args: {
		rowKey: "run-1",
		collapsed: true,
		onToggle: fn(),
		...run(SETTLED),
	},
} satisfies Meta<typeof ToolRunRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		await expect(within(canvasElement).getByRole("button")).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onToggle).toHaveBeenCalledWith("run-1", false);
	},
};

export const Expanded: Story = { args: { collapsed: false } };

export const WithThinking: Story = {
	args: {
		collapsed: false,
		...run(SETTLED, [
			TOOLS.read,
			thinking,
			TOOLS.search,
			TOOLS.edited,
			TOOLS.command,
		]),
	},
};

/** Every call still running: the summary sweeps. */
export const AllRunning: Story = {
	args: run([TOOLS.editing, TOOLS.commandRunning, TOOLS.list]),
	play: async ({ canvasElement }) => {
		const bright =
			canvasElement.querySelector<HTMLElement>("button [data-text]");
		const grey = bright?.parentElement?.parentElement;
		if (!bright || !grey) throw new Error("No sweeping summary");
		await expect(bright.dataset.text).toBe(grey.firstChild?.textContent);
		await expect(getComputedStyle(grey, "::first-letter").textTransform).toBe(
			getComputedStyle(grey).textTransform,
		);
	},
};

/** Collapsed with one call running: that call shows under the summary. */
export const CollapsedWithCurrent: Story = {
	args: run([...SETTLED, TOOLS.commandRunning]),
};

/** The run of the working turn shows its last three steps. */
export const ActiveTail: Story = {
	args: { active: true, ...run([...SETTLED, TOOLS.commandRunning]) },
};

export const FailedSteps: Story = {
	args: {
		collapsed: false,
		...run([TOOLS.editFailed, TOOLS.commandFailed, TOOLS.editDeclined]),
	},
};

export const NestedTask: Story = {
	args: {
		collapsed: false,
		...run([taskCall, TOOLS.read]),
		childLists: [TASK_CHILDREN, undefined],
	},
	decorators: [withNestedItems([taskCall, ...TASK_CHILDREN, TOOLS.read])],
};

export const Subagents: Story = {
	args: {
		collapsed: false,
		...run([
			subagentCall(),
			subagentCall({
				id: "subagent-2",
				title: "Test writer",
				subagentStatus: "idle",
				status: "completed",
			}),
		]),
	},
};

const manySteps = Array.from({ length: 40 }, (_, index) =>
	toolCall({
		...[
			TOOLS.readLongPath,
			TOOLS.commandLong,
			TOOLS.editLongPath,
			TOOLS.unbrokenTitle,
		][index % 4],
		id: `many-${index}`,
	}),
);

export const ManyLongStepsNarrow: Story = {
	args: { collapsed: false, ...run(manySteps) },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const ManyLongStepsWide: Story = {
	args: { collapsed: false, ...run(manySteps) },
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongThinkingNarrow: Story = {
	args: {
		collapsed: false,
		...run(
			[TOOLS.read],
			[{ ...thinking, text: `${LONG_SENTENCE} ${LONG_WORD}` }, TOOLS.read],
		),
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
