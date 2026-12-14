import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Item } from "@superset/chat/protocol";
import { fn } from "storybook/test";
import {
	freezeNow,
	LONG_SENTENCE,
	LONG_WORD,
	STARTED_MS,
	subagentCall,
	subagentChildren,
	TASK_CHILDREN,
	TOOLS,
	taskCall,
} from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../ToolCallRow/storyChecks";
import { withNestedItems } from "../../../ToolCallRow/storyProviders";
import { ItemRow } from "./ItemRow";

const byId = (id: string) =>
	TASK_CHILDREN.find((item) => item.id === id) as Item;
const topLevel = (item: Item): Item => ({ ...item, parentItemId: undefined });

const meta = {
	component: ItemRow,
	decorators: [paneDecorator, withNestedItems([taskCall, ...TASK_CHILDREN])],
	beforeEach: () => freezeNow(),
	args: {
		item: TOOLS.command,
		text: "",
		harness: "claude",
		onRespond: fn(),
	},
} satisfies Meta<typeof ItemRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A tool call sits on the rail. */
export const ToolCall: Story = {};

/** A tool call with children: the parent row and its steps. */
export const NestedToolCall: Story = {
	args: { item: taskCall, childItems: TASK_CHILDREN },
};

/** A subagent call is an event line, off the rail. */
export const SubagentCall: Story = { args: { item: subagentCall() } };

export const SubagentChildren: Story = {
	args: { item: taskCall, childItems: subagentChildren(3) },
	decorators: [withNestedItems([taskCall, ...subagentChildren(3)])],
};

export const UserMessage: Story = {
	args: {
		item: {
			id: "user-1",
			kind: "user_message",
			startedAtMs: STARTED_MS,
			content: [{ type: "text", text: "Fix the cart total rounding." }],
		},
	},
};

export const AgentMessage: Story = {
	args: {
		item: topLevel(byId("child-reply")),
		text: "Rounding is correct. One test still expects the old total.",
	},
};

export const Reasoning: Story = {
	args: {
		item: topLevel(byId("child-thinking")),
		text: "The total now multiplies by quantity, so the old tests will fail.",
	},
};

export const Plan: Story = { args: { item: topLevel(byId("child-plan")) } };

export const Notice: Story = { args: { item: topLevel(byId("child-notice")) } };

export const Approval: Story = {
	args: {
		item: {
			id: "approval-1",
			kind: "approval_request",
			startedAtMs: STARTED_MS,
			targetItemId: "tool-command",
			title: "Run bun test packages/billing",
			status: "pending",
			options: [
				{ optionId: "allow", label: "Allow", kind: "allow_once" },
				{ optionId: "deny", label: "Deny", kind: "reject_once" },
			],
		},
		approvalTarget: TOOLS.command,
		asker: "Billing reviewer",
	},
};

export const UnknownItem: Story = {
	args: {
		item: { id: "future-1", kind: "future_kind", startedAtMs: STARTED_MS },
	},
};

export const LongToolTitleNarrow: Story = {
	args: {
		item: { ...TOOLS.longTitle, title: `${LONG_SENTENCE} ${LONG_WORD}` },
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
