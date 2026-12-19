import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	freezeNow,
	LONG_WORD,
	TASK_CHILDREN,
	TOOLS,
	taskCall,
	toolCall,
} from "../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../ToolCallRow/storyChecks";
import { withNestedItems } from "../ToolCallRow/storyProviders";
import { ChildItemsList } from "./ChildItemsList";

const meta = {
	component: ChildItemsList,
	decorators: [paneDecorator, withNestedItems([taskCall, ...TASK_CHILDREN])],
	beforeEach: () => freezeNow(),
	args: { parentId: "task-1" },
} satisfies Meta<typeof ChildItemsList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Indented: Story = {};

export const Flat: Story = { args: { flat: true } };

/** A parent with no children renders nothing. */
export const Empty: Story = { decorators: [withNestedItems([taskCall])] };

const manyChildren = Array.from({ length: 30 }, (_, index) =>
	toolCall({
		...(index % 2 ? TOOLS.commandLong : TOOLS.editLongPath),
		id: `child-${index}`,
		parentItemId: "task-1",
		title: index % 2 ? TOOLS.commandLong.title : `${LONG_WORD}-${index}`,
	}),
);

export const ManyNarrow: Story = {
	decorators: [withNestedItems([taskCall, ...manyChildren])],
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const ManyWide: Story = {
	decorators: [withNestedItems([taskCall, ...manyChildren])],
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
