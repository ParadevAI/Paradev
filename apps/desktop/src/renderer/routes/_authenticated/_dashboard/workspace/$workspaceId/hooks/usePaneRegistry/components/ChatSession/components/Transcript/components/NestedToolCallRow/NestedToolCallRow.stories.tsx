import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	freezeNow,
	LONG_SENTENCE,
	subagentCall,
	subagentChildren,
	TASK_CHILDREN,
	TOOLS,
	taskCall,
	toolCall,
} from "../ToolCallRow/fixtures";
import {
	expectEllipsisWhereCut,
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../ToolCallRow/storyChecks";
import { withNestedItems } from "../ToolCallRow/storyProviders";
import { NestedToolCallRow } from "./NestedToolCallRow";

const meta = {
	component: NestedToolCallRow,
	beforeEach: () => freezeNow(),
	decorators: [paneDecorator, withNestedItems([taskCall, ...TASK_CHILDREN])],
	args: { item: taskCall },
} satisfies Meta<typeof NestedToolCallRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A task with its own steps under it. */
export const WithChildren: Story = {};

/** A call with no children is a plain tool row. */
export const NoChildren: Story = {
	args: { item: TOOLS.command },
	decorators: [withNestedItems([TOOLS.command])],
};

/** A subagent call is one event line. */
export const Subagent: Story = {
	args: { item: subagentCall() },
	decorators: [withNestedItems([subagentCall()])],
};

/** A task whose children are all subagents shows one line per subagent. */
export const SubagentChildren: Story = {
	decorators: [withNestedItems([taskCall, ...subagentChildren(4)])],
};

export const ManySubagentsNarrow: Story = {
	decorators: [
		withNestedItems([
			taskCall,
			...subagentChildren(12).map((item) => ({
				...item,
				title: `${item.title}: ${LONG_SENTENCE}`,
			})),
		]),
	],
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await expectLaidOut(canvasElement);
		await expectEllipsisWhereCut(canvasElement);
	},
};

export const ManyChildrenNarrow: Story = {
	args: { item: { ...taskCall, title: LONG_SENTENCE } },
	decorators: [
		withNestedItems([
			{ ...taskCall, title: LONG_SENTENCE },
			...Array.from({ length: 15 }, (_, index) =>
				toolCall({
					...TOOLS.readLongPath,
					id: `child-long-${index}`,
					parentItemId: "task-1",
				}),
			),
		]),
	],
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
