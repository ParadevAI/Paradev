import type { Meta, StoryObj } from "@storybook/react-native";
import type { Notice, Reasoning } from "@superset/chat/protocol";
import type { ComponentProps } from "react";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ChatRowView } from "./ChatRowView";
import {
	AGENT_REPLY,
	EDIT_ROUTER,
	itemRow,
	MIGRATION_APPROVAL,
	READ_ROUTER,
	RELEASE_PLAN,
	RUN_TESTS_RUNNING,
	SEARCH_CALLERS,
	STARTED_AT_MS,
} from "./fixtures";

const REASONING_TEXT =
	"The list query reads every row for the user. Archived rows have deletedAt set, so the filter belongs in listWorkspaces, not in each caller.";

const REASONING_DONE: Reasoning = {
	id: "reasoning-done",
	kind: "reasoning",
	startedAtMs: STARTED_AT_MS,
	completedAtMs: STARTED_AT_MS + 6_000,
	text: REASONING_TEXT,
};

const COMPACTION_NOTICE: Notice = {
	id: "notice-compaction",
	kind: "notice",
	startedAtMs: STARTED_AT_MS,
	noticeKind: "compaction",
	text: "Conversation compacted",
};

const ERROR_NOTICE: Notice = {
	id: "notice-error",
	kind: "notice",
	startedAtMs: STARTED_AT_MS,
	noticeKind: "error",
	text: "Claude Code exited with code 1",
};

type ChatRowArgs = Omit<
	ComponentProps<typeof ChatRowView>,
	| "onDiscardPrompt"
	| "onLongPressMessage"
	| "onEditMessage"
	| "onOpenActivity"
	| "onRespond"
	| "onRetryPrompt"
>;

const meta = {
	title: "workspace/ChatRowView",
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		row: {
			kind: "working",
			key: "working:turn-1",
			working: {
				startedAtMs: STARTED_AT_MS,
				phase: "input",
				live: true,
				inputRequested: false,
			},
		},
		text: "",
		harness: "claude-code",
		isLastReply: false,
	},
	render: (args) => (
		<ChatRowView
			{...args}
			onDiscardPrompt={action("discard prompt")}
			onLongPressMessage={action("long press message")}
			onEditMessage={action("edit message")}
			onOpenActivity={action("open activity")}
			onRespond={async (approvalId, decision) =>
				action("respond")(approvalId, decision)
			}
			onRetryPrompt={action("retry prompt")}
		/>
	),
} satisfies Meta<ChatRowArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A running turn that waits for an answer. */
export const WaitingForInput: Story = {};

export const UserMessage: Story = {
	args: {
		row: itemRow({
			id: "user-1",
			kind: "user_message",
			startedAtMs: STARTED_AT_MS,
			content: [
				{
					type: "text",
					text: "Hide archived workspaces from the list endpoint.",
				},
			],
		}),
	},
};

/** The prompt is still in the outbox. */
export const Sending: Story = {
	args: {
		row: {
			kind: "outbox",
			key: "client-1",
			entry: {
				commandId: "command-1",
				clientId: "client-1",
				content: [{ type: "text", text: "Now add a test for it." }],
				state: "inflight",
				attempts: 1,
				lastError: null,
			},
		},
	},
};

export const AgentReply: Story = {
	args: {
		row: itemRow(AGENT_REPLY),
		text: AGENT_REPLY.text,
		isLastReply: true,
	},
};

export const ReasoningStreaming: Story = {
	args: {
		row: itemRow({ ...REASONING_DONE, completedAtMs: undefined }),
		text: REASONING_TEXT,
	},
};

export const ReasoningDone: Story = {
	args: { row: itemRow(REASONING_DONE), text: REASONING_TEXT },
};

/** The thought has started and no text has arrived. */
export const ReasoningStarted: Story = {
	args: {
		row: itemRow({ ...REASONING_DONE, completedAtMs: undefined, text: "" }),
	},
};

/** A finished thought that rounds to 0 seconds still reads "Thinking...". */
export const ReasoningUnderHalfASecond: Story = {
	args: {
		row: itemRow({ ...REASONING_DONE, completedAtMs: STARTED_AT_MS + 400 }),
		text: REASONING_TEXT,
	},
};

export const ToolCall: Story = { args: { row: itemRow(READ_ROUTER) } };

export const ToolRun: Story = {
	args: {
		row: {
			kind: "tool_run",
			key: "run-1",
			items: [READ_ROUTER, SEARCH_CALLERS, EDIT_ROUTER],
		},
	},
};

export const Activity: Story = {
	args: {
		row: {
			kind: "activity",
			key: "activity:1",
			rows: [itemRow(READ_ROUTER), itemRow(RUN_TESTS_RUNNING)],
		},
	},
};

export const Plan: Story = { args: { row: itemRow(RELEASE_PLAN) } };

export const Approval: Story = { args: { row: itemRow(MIGRATION_APPROVAL) } };

export const CompactionNotice: Story = {
	args: { row: itemRow(COMPACTION_NOTICE) },
};

export const ErrorNotice: Story = { args: { row: itemRow(ERROR_NOTICE) } };

export const TurnEnd: Story = {
	args: {
		row: { kind: "turn_end", key: "end:1", durationMs: 95_000, stopped: false },
	},
};

export const TurnStopped: Story = {
	args: {
		row: {
			kind: "turn_status",
			key: "status:1",
			status: "interrupted",
			message: undefined,
		},
	},
};

export const TurnPaused: Story = {
	args: {
		row: {
			kind: "turn_status",
			key: "status:1",
			status: "paused",
			message: undefined,
		},
	},
};

export const TurnUsageLimit: Story = {
	args: {
		row: {
			kind: "turn_status",
			key: "status:1",
			status: "limited",
			message: undefined,
		},
	},
};

export const TurnFailed: Story = {
	args: {
		row: {
			kind: "turn_status",
			key: "status:1",
			status: "failed",
			message: "Anthropic API returned 529: the service is overloaded.",
		},
	},
};

/** A failed turn with no message from the host. */
export const TurnFailedWithoutMessage: Story = {
	args: {
		row: {
			kind: "turn_status",
			key: "status:1",
			status: "failed",
			message: undefined,
		},
	},
};

export const TurnModelUnavailable: Story = {
	args: {
		row: {
			kind: "turn_status",
			key: "status:1",
			status: "model_unavailable",
			message: "The selected model is not available.",
		},
	},
};
