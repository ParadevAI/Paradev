import type { Meta, StoryObj } from "@storybook/react-native";
import { emptySnapshot, type SessionSnapshot } from "@superset/chat/core";
import type { Item, Turn, UserMessage } from "@superset/chat/protocol";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { action } from "storybook/actions";
import {
	answered,
	TWO_QUESTIONS,
} from "../../../components/ChatRowView/components/ApprovalCard/components/AnsweredQuestion/fixtures";
import {
	AGENT_REPLY,
	READ_ROUTER,
	STARTED_AT_MS,
} from "../../../components/ChatRowView/fixtures";
import { LoadClockContext } from "../../../hooks/useLoadClock";
import { StoredChatView } from "./StoredChatView";

const PROMPT: UserMessage = {
	id: "user-1",
	kind: "user_message",
	startedAtMs: STARTED_AT_MS,
	content: [
		{
			type: "text",
			text: "Hide archived workspaces from the list endpoint.",
		},
	],
};

function chat(items: Item[], turn: Partial<Turn>): SessionSnapshot {
	return {
		...emptySnapshot(),
		turns: new Map([
			["turn-1", { id: "turn-1", startedAtMs: STARTED_AT_MS, ...turn } as Turn],
		]),
		items: new Map(items.map((item) => [item.id, { item, turnId: "turn-1" }])),
	};
}

const FINISHED = chat([PROMPT, READ_ROUTER, AGENT_REPLY], {
	status: "completed",
});

const meta = {
	title: "workspace/StoredChatView",
	component: StoredChatView,
	parameters: { ownsScroll: true },
	decorators: [
		(Story) => (
			<HeaderHeightContext.Provider value={0}>
				<LoadClockContext.Provider value={0}>
					<Story />
				</LoadClockContext.Provider>
			</HeaderHeightContext.Provider>
		),
	],
	args: {
		workspaceId: "6f1c2a9e-4b7d-4e15-9a3c-2d8e5f0b7c41",
		snapshot: FINISHED,
		pendingPrompts: [],
		history: "loaded",
		onRetryHistory: action("retry history"),
	},
} satisfies Meta<typeof StoredChatView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loaded: Story = {};

export const AnsweredQuestion: Story = {
	args: {
		snapshot: chat(
			[
				PROMPT,
				answered(TWO_QUESTIONS, {
					database_custom: "SQLite",
					checks: ["types", "tests"],
				}),
				AGENT_REPLY,
			],
			{ status: "completed" },
		),
	},
};

/** The history is pending: the chat says so and does not look empty. */
export const Loading: Story = {
	args: { snapshot: emptySnapshot(), loading: true },
};

export const LoadingWhileUnreachable: Story = {
	args: {
		snapshot: emptySnapshot(),
		loading: true,
		notice: {
			message: "Couldn't reach workspace",
			action: "Try again",
			onRetry: action("try again"),
		},
	},
};

export const HistoryFailed: Story = {
	args: { snapshot: emptySnapshot(), history: "failed" },
};

export const HistoryRetrying: Story = {
	args: { snapshot: emptySnapshot(), history: "retrying" },
};

export const Truncated: Story = { args: { truncated: true } };

/** The turn runs and no token has arrived. */
export const FirstResponsePending: Story = {
	args: { snapshot: chat([PROMPT], { status: "running" }) },
};

/** Sent while the workspace wakes. */
export const PromptWaiting: Story = {
	args: {
		pendingPrompts: [[{ type: "text", text: "Then run the mobile tests." }]],
	},
};

export const Unreachable: Story = {
	args: {
		notice: {
			message: "Couldn't reach workspace",
			action: "Try again",
			onRetry: action("try again"),
		},
	},
};
