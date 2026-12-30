import type { Meta, StoryObj } from "@storybook/react-native";
import type { SessionSnapshot } from "@superset/chat/core";
import { View } from "react-native";
import { action } from "storybook/actions";
import {
	AGENT_REPLY,
	itemRow,
	MIGRATION_APPROVAL,
	REVIEW_SUBAGENT,
} from "../ChatRowView/fixtures";
import { ChatTranscriptRow } from "./ChatTranscriptRow";

const NO_ITEMS: SessionSnapshot["items"] = new Map();

const WITH_SUBAGENT: SessionSnapshot["items"] = new Map([
	[REVIEW_SUBAGENT.id, { item: REVIEW_SUBAGENT, turnId: "turn-1" }],
]);

const WITH_UNTITLED_SUBAGENT: SessionSnapshot["items"] = new Map([
	[
		REVIEW_SUBAGENT.id,
		{ item: { ...REVIEW_SUBAGENT, title: "" }, turnId: "turn-1" },
	],
]);

const meta = {
	title: "workspace/ChatTranscriptRow",
	component: ChatTranscriptRow,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full border-y border-dashed border-white/15 px-4">
				<Story />
			</View>
		),
	],
	args: {
		row: itemRow(AGENT_REPLY),
		text: AGENT_REPLY.text,
		position: "single",
		isLastReply: true,
		items: NO_ITEMS,
		harness: "claude-code",
		onRespond: async (approvalId, decision) =>
			action("respond")(approvalId, decision),
		onRetryPrompt: action("retry prompt"),
		onDiscardPrompt: action("discard prompt"),
		onLongPressMessage: action("long press message"),
		onOpenActivity: action("open activity"),
	},
} satisfies Meta<typeof ChatTranscriptRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Ends its group, so the larger gap follows. */
export const EndsGroup: Story = {};

/** More rows from the same side follow, so the gap is smaller. */
export const InsideGroup: Story = {
	args: { position: "first", isLastReply: false },
};

/** An approval whose parent is a subagent names it. */
export const SubagentApproval: Story = {
	args: {
		row: itemRow({
			...MIGRATION_APPROVAL,
			parentItemId: REVIEW_SUBAGENT.id,
		}),
		text: "",
		items: WITH_SUBAGENT,
	},
};

/** The subagent has no title, so the label is generic. */
export const UntitledSubagentApproval: Story = {
	args: { ...SubagentApproval.args, items: WITH_UNTITLED_SUBAGENT },
};
