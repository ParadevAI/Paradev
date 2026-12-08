import type { Meta, StoryObj } from "@storybook/react-vite";
import { deriveChildrenByParent } from "@superset/chat/core";
import type { AgentMessage, Item } from "@superset/chat/protocol";
import { fn } from "storybook/test";
import { ChatPaneActionsProvider } from "../../../../providers/ChatPaneActionsProvider";
import { TurnFailureActionsProvider } from "../../../../providers/TurnFailureActionsProvider";
import type { TranscriptRow } from "../../utils/transcriptRows";
import {
	freezeNow,
	LONG_SENTENCE,
	LONG_WORD,
	STARTED_MS,
	STORY_NOW_MS,
	storySnapshot,
	TASK_CHILDREN,
	TOOLS,
	taskCall,
} from "../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../ToolCallRow/storyChecks";
import { withNestedItems } from "../ToolCallRow/storyProviders";
import { offlineHost } from "./components/TurnChangesCard/storyOfflineHost";
import { TurnGroupSection } from "./TurnGroupSection";

const reply: AgentMessage = {
	id: "reply-1",
	kind: "agent_message",
	startedAtMs: STARTED_MS + 30_000,
	text: "The cart total now counts quantity and tax. All billing tests pass.",
};

const RUN = [TOOLS.read, TOOLS.search, TOOLS.edited, TOOLS.command];
const ITEMS: Item[] = [...RUN, taskCall, ...TASK_CHILDREN, reply];
const SNAPSHOT = storySnapshot(ITEMS);

const ROWS = {
	working: {
		kind: "working",
		key: "working",
		groupStart: true,
		startedAtMs: STARTED_MS,
		completedAtMs: undefined,
		running: true,
		waiting: false,
		stopped: false,
	},
	worked: {
		kind: "working",
		key: "worked",
		groupStart: true,
		startedAtMs: STARTED_MS,
		completedAtMs: STORY_NOW_MS,
		running: false,
		waiting: false,
		stopped: false,
	},
	toolCall: {
		kind: "item",
		key: "item-tool",
		groupStart: false,
		item: TOOLS.commandFailed,
	},
	nestedTask: {
		kind: "item",
		key: "item-task",
		groupStart: false,
		item: taskCall,
	},
	reply: { kind: "item", key: "item-reply", groupStart: false, item: reply },
	toolRun: {
		kind: "tool_run",
		key: "run-1",
		groupStart: false,
		items: RUN,
		steps: RUN,
		defaultCollapsed: true,
	},
	outboxSending: {
		kind: "outbox",
		key: "outbox-1",
		groupStart: true,
		entry: {
			commandId: "command-1",
			clientId: "client-1",
			content: [{ type: "text", text: "Also update the changelog." }],
			state: "inflight",
			attempts: 1,
			lastError: null,
		},
	},
	outboxFailed: {
		kind: "outbox",
		key: "outbox-2",
		groupStart: true,
		entry: {
			commandId: "command-2",
			clientId: "client-2",
			content: [{ type: "text", text: "Also update the changelog." }],
			state: "failed",
			attempts: 3,
			lastError: "The host did not answer.",
		},
	},
	failed: {
		kind: "turn_status",
		key: "status-failed",
		groupStart: false,
		turnId: "turn-1",
		status: "failed",
		error: {
			kind: "timeout",
			message: "The agent did not answer for 5 minutes.",
		},
		latest: true,
	},
	stopped: {
		kind: "turn_status",
		key: "status-stopped",
		groupStart: false,
		turnId: "turn-1",
		status: "interrupted",
		error: undefined,
		latest: true,
		userStop: "tool_use",
	},
	changedFiles: {
		kind: "changed_files",
		key: "changed-1",
		groupStart: false,
		turnId: "turn-1",
		files: [
			{
				path: "/repo/src/cart/total.ts",
				kind: "modified",
				stats: { additions: 3, deletions: 3 },
			},
			{
				path: "/repo/src/cart/discount.ts",
				kind: "added",
				stats: { additions: 18, deletions: 0 },
			},
		],
		calls: [TOOLS.edited, TOOLS.created],
		toolCallIds: [TOOLS.edited.id, TOOLS.created.id],
	},
	replyFooter: {
		kind: "reply_footer",
		key: "footer-1",
		groupStart: false,
		item: reply,
	},
} satisfies Record<string, TranscriptRow>;

const meta = {
	component: TurnGroupSection,
	decorators: [
		paneDecorator,
		withNestedItems(ITEMS),
		(Story) => (
			<TurnFailureActionsProvider
				value={{
					blocked: false,
					continueTask: fn(),
					changeModel: fn(),
					dismissed: new Set(),
					setDismissed: fn(),
				}}
			>
				<ChatPaneActionsProvider
					openDiff={fn()}
					openFile={fn()}
					worktreePath="/repo"
				>
					<Story />
				</ChatPaneActionsProvider>
			</TurnFailureActionsProvider>
		),
		offlineHost,
	],
	beforeEach: () => freezeNow(),
	args: {
		row: ROWS.working,
		lastReply: true,
		snapshot: SNAPSHOT,
		childrenByParent: deriveChildrenByParent(SNAPSHOT),
		isEntryCollapsed: (_key, defaultCollapsed) => defaultCollapsed,
		onToggleEntry: fn(),
		onRespond: fn(),
		onRetryPrompt: fn(),
		onDiscardPrompt: fn(),
		onFork: fn(),
	},
} satisfies Meta<typeof TurnGroupSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {};

export const Worked: Story = { args: { row: ROWS.worked } };

export const ToolCallItem: Story = { args: { row: ROWS.toolCall } };

export const NestedTaskItem: Story = { args: { row: ROWS.nestedTask } };

export const AgentReply: Story = { args: { row: ROWS.reply } };

export const ToolRun: Story = { args: { row: ROWS.toolRun } };

export const ToolRunExpanded: Story = {
	args: { row: ROWS.toolRun, isEntryCollapsed: () => false },
};

export const OutboxSending: Story = { args: { row: ROWS.outboxSending } };

export const OutboxFailed: Story = { args: { row: ROWS.outboxFailed } };

export const OutboxFailedNarrowGerman: Story = {
	decorators: [
		(Story) => (
			<div className="px-4">
				<Story />
			</div>
		),
	],
	args: { row: ROWS.outboxFailed },
	globals: { locale: "de" },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const TurnFailed: Story = { args: { row: ROWS.failed } };

export const TurnStopped: Story = { args: { row: ROWS.stopped } };

export const ChangedFiles: Story = { args: { row: ROWS.changedFiles } };

export const ReplyFooter: Story = { args: { row: ROWS.replyFooter } };

const longRun: TranscriptRow = {
	...ROWS.toolRun,
	items: [
		TOOLS.readLongPath,
		TOOLS.commandLong,
		TOOLS.editLongPath,
		TOOLS.unbrokenTitle,
	],
	steps: [
		TOOLS.readLongPath,
		TOOLS.commandLong,
		TOOLS.editLongPath,
		TOOLS.unbrokenTitle,
	],
};

/** One whole turn, row after row, as the transcript lays it out. */
function WholeTurn(
	props: { rows: TranscriptRow[] } & React.ComponentProps<
		typeof TurnGroupSection
	>,
) {
	const { rows, row: _row, ...rest } = props;
	return (
		<div className="flex flex-col gap-1">
			{rows.map((row) => (
				<TurnGroupSection key={row.key} {...rest} row={row} />
			))}
		</div>
	);
}

const failedLong: TranscriptRow = {
	...ROWS.failed,
	error: {
		kind: "crashed",
		message: `${LONG_SENTENCE} ${LONG_WORD}`,
		detail: LONG_WORD,
	},
};

const WHOLE_TURN = [
	ROWS.outboxFailed,
	longRun,
	{ ...ROWS.toolCall, item: TOOLS.commandLong },
	ROWS.nestedTask,
	ROWS.reply,
	ROWS.changedFiles,
	failedLong,
	ROWS.worked,
];

export const WholeTurnNarrow: Story = {
	render: (args) => <WholeTurn {...args} rows={WHOLE_TURN} />,
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const WholeTurnWide: Story = {
	render: (args) => <WholeTurn {...args} rows={WHOLE_TURN} />,
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
