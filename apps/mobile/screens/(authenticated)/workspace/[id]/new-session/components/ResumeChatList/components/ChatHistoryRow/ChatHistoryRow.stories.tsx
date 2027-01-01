import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ChatHistoryRow } from "./ChatHistoryRow";

const ENTRY = {
	key: "claude-acp:native-1",
	harness: "claude-acp",
	harnessSessionId: "native-1",
	sessionId: "session-1",
	agentConfigId: "config-claude",
	agentIconId: "claude",
	agentLabel: "Claude Code",
	title: "Skip archived workspaces in the list query",
	updatedAt: Date.now() - 3 * 60 * 60 * 1000,
};

const meta = {
	title: "workspace/ChatHistoryRow",
	component: ChatHistoryRow,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-5">
				<Story />
			</View>
		),
	],
	args: { entry: ENTRY, resuming: false, onPress: action("resume") },
} satisfies Meta<typeof ChatHistoryRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Resuming: Story = { args: { resuming: true } };

/** An agent can take the whole first message as the title. */
export const LongTitle: Story = {
	args: {
		entry: {
			...ENTRY,
			title:
				"Read the cloud workspace hooks, run the mobile typecheck, then fix anything it finds without touching the archived list screen or its tests",
		},
	},
};

/** Some agents list a chat with no title and no date. */
export const Untitled: Story = {
	args: { entry: { ...ENTRY, title: undefined, updatedAt: 0 } },
};
