import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Item } from "@superset/chat/protocol";
import { expect, within } from "storybook/test";
import {
	freezeNow,
	LONG_SENTENCE,
	LONG_WORD,
	STARTED_MS,
	storySnapshot,
	subagentCall,
	TASK_CHILDREN,
	taskCall,
} from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../ToolCallRow/storyChecks";
import { withNestedItems } from "../../../ToolCallRow/storyProviders";
import { ChildItem } from "./ChildItem";

const ITEMS = [taskCall, ...TASK_CHILDREN];
const byId = (id: string) => ITEMS.find((item) => item.id === id) as Item;

const meta = {
	component: ChildItem,
	decorators: [paneDecorator, withNestedItems(ITEMS)],
	beforeEach: () => freezeNow(),
	args: { item: byId("child-prompt"), snapshot: storySnapshot(ITEMS) },
} satisfies Meta<typeof ChildItem>;

export default meta;
type Story = StoryObj<typeof meta>;

const leadAgent = subagentCall({ id: "lead-agent", title: "Billing lead" });
const NAMED_PARENT = [
	leadAgent,
	{ ...taskCall, parentItemId: leadAgent.id },
	...TASK_CHILDREN,
];

/** A prompt from a parent subagent names that subagent. */
export const PromptFromParent: Story = {
	args: { snapshot: storySnapshot(NAMED_PARENT) },
	decorators: [withNestedItems(NAMED_PARENT)],
	globals: { locale: "en" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("from Billing lead"),
		).toBeVisible();
	},
};

/** With no parent in the transcript it says "from main agent". */
export const PromptFromMainAgent: Story = {
	args: {
		item: { ...byId("child-prompt"), parentItemId: "missing-parent" },
	},
};

export const Reasoning: Story = { args: { item: byId("child-thinking") } };

export const ToolCall: Story = { args: { item: byId("child-command") } };

export const Plan: Story = { args: { item: byId("child-plan") } };

export const Notice: Story = { args: { item: byId("child-notice") } };

export const AgentMessage: Story = { args: { item: byId("child-reply") } };

export const NestedSubagent: Story = {
	args: { item: subagentCall({ parentItemId: "task-1" }) },
};

export const ApprovalRequest: Story = {
	args: {
		item: {
			id: "child-approval",
			kind: "approval_request",
			parentItemId: "task-1",
			startedAtMs: STARTED_MS + 8,
			targetItemId: null,
			title: "Run bun test packages/billing",
			status: "pending",
			options: [
				{ optionId: "allow", label: "Allow", kind: "allow_once" },
				{ optionId: "deny", label: "Deny", kind: "reject_once" },
			],
		},
	},
};

/** Unknown item kinds render nothing. */
export const UnknownKind: Story = {
	args: {
		item: { id: "child-future", kind: "future_kind", startedAtMs: STARTED_MS },
	},
};

const longReply = {
	...byId("child-reply"),
	text: `${LONG_SENTENCE} ${LONG_WORD}`,
};

export const LongReplyNarrow: Story = {
	args: {
		item: longReply,
		snapshot: storySnapshot([taskCall, longReply]),
	},
	decorators: [withNestedItems([taskCall, longReply])],
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
