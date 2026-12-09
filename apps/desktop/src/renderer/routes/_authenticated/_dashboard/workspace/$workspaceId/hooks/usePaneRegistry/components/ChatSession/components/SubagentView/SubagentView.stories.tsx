import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	deriveChildrenByParent,
	type SessionSnapshot,
} from "@superset/chat/core";
import type {
	AgentMessage,
	ApprovalRequest,
	Item,
	ToolCall,
	UserMessage,
} from "@superset/chat/protocol";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectNoSqueezedText,
} from "renderer/lib/storybook/layoutChecks";
import { fn } from "storybook/test";
import { NestedItemsProvider } from "../Transcript/providers/NestedItemsProvider";
import { TranscriptPluginsProvider } from "../Transcript/providers/TranscriptPluginsProvider";
import { SubagentView } from "./SubagentView";

const LONG =
	"I read every settings page and found three that break at narrow widths: the usage page, the agents page and the keyboard page, because their tables do not wrap";
const UNBROKEN =
	"apps/desktop/src/renderer/routes/_authenticated/settings/keyboard/components/KeyboardShortcutsTable/KeyboardShortcutsTable.tsx";

const explore: ToolCall = {
	id: "subagent:c1",
	kind: "tool_call",
	title: "Explore",
	toolKind: "think",
	toolName: "subagent",
	status: "running",
	content: [{ type: "text", text: "Find the settings pages that break" }],
	startedAtMs: 1,
	subagent: true,
};

const child = <T extends Item>(item: Omit<T, "parentItemId">): T =>
	({ ...item, parentItemId: "subagent:c1" }) as T;

const reply = (text: string, id = "m1") =>
	child<AgentMessage>({
		id: `sub:c1:agent_message:${id}`,
		kind: "agent_message",
		text,
		startedAtMs: 2,
	});

const read: ToolCall = child<ToolCall>({
	id: "sub:c1:read-1",
	kind: "tool_call",
	title: UNBROKEN,
	toolKind: "read",
	toolName: "read",
	status: "completed",
	content: [],
	startedAtMs: 3,
});

const steer: UserMessage = child<UserMessage>({
	id: "sub:c1:user_message:u1",
	kind: "user_message",
	content: [{ type: "text", text: "Skip the tests" }],
	startedAtMs: 4,
});

const approval: ApprovalRequest = child<ApprovalRequest>({
	id: "sub:c1:approval-1",
	kind: "approval_request",
	targetItemId: null,
	title: UNBROKEN,
	reason: LONG,
	status: "pending",
	startedAtMs: 5,
});

function snapshotOf(items: readonly Item[]): SessionSnapshot {
	return {
		session: { status: "running", harness: "claude", backgroundTasks: [] },
		turns: new Map(),
		items: new Map(items.map((item) => [item.id, { item, turnId: "t1" }])),
		liveStreams: new Map(),
		cursor: null,
		pendingReset: null,
	};
}

const meta = {
	component: SubagentView,
	decorators: [
		(Story, { parameters }) => {
			const snapshot = snapshotOf(
				parameters.items ?? [explore, reply("Here is what I found"), read],
			);
			return (
				<TranscriptPluginsProvider value={[]}>
					<NestedItemsProvider
						value={{
							snapshot,
							childrenByParent: deriveChildrenByParent(snapshot),
							requestItemBodies: () => {},
							respondToApproval: fn(),
							openSubagent: fn(),
						}}
					>
						<div
							className="flex h-[36rem] flex-col border"
							data-testid="pane"
							style={{ width: parameters.paneWidth ?? 720 }}
						>
							<Story />
						</div>
					</NestedItemsProvider>
				</TranscriptPluginsProvider>
			);
		},
	],
	args: { itemId: "subagent:c1" },
} satisfies Meta<typeof SubagentView>;

export default meta;
type Story = StoryObj<typeof meta>;

const check = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
	const pane = canvasElement.querySelector("[data-testid=pane]");
	if (!pane) throw new Error("no pane");
	expectInsideBox(pane);
	expectNoSqueezedText(pane);
	expectNoPageScroll();
};

export const Running: Story = {};

export const NothingYet: Story = { parameters: { items: [explore] } };

export const MissingItem: Story = { args: { itemId: "subagent:gone" } };

export const SteeredWithQueue: Story = {
	parameters: { items: [explore, reply("Here is what I found"), steer] },
	args: {
		queued: [
			{ id: "q1", content: [{ type: "text", text: "Then list the fixes" }] },
		],
	},
};

export const PendingApproval: Story = {
	parameters: { items: [explore, read, approval] },
	play: check,
};

export const LongContent: Story = {
	parameters: {
		items: [
			explore,
			reply(LONG),
			read,
			reply(`${UNBROKEN} ${LONG}`, "m2"),
			approval,
		],
	},
	play: check,
};

export const Narrow: Story = {
	parameters: {
		paneWidth: 320,
		items: [explore, reply(LONG), read, approval],
	},
	play: check,
};

export const Wide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The pane is as wide as the canvas, plus the frame padding",
		},
		paneWidth: 1200,
		items: [explore, reply(LONG), read, approval],
	},
	play: check,
};
