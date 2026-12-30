import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import type { TranscriptEntry } from "@/lib/voice/voiceStore";
import { VoiceTranscript } from "./VoiceTranscript";

const CONVERSATION: TranscriptEntry[] = [
	{
		id: "1",
		role: "user",
		text: "What is the agent in the storybook workspace doing?",
		final: true,
	},
	{
		id: "2",
		role: "tool",
		name: "list_workspaces",
		subject: null,
		status: "done",
	},
	{
		id: "3",
		role: "tool",
		name: "read_session",
		subject: "mobile-storybook-stories",
		status: "done",
	},
	{
		id: "4",
		role: "assistant",
		text: "It is writing stories for the voice screens. It has finished the dock and the orb and is on the transcript now.",
		final: true,
	},
	{
		id: "5",
		role: "user",
		text: "Tell it to run the type check when it is done.",
		final: true,
	},
	{
		id: "6",
		role: "tool",
		name: "send_message",
		subject: "mobile-storybook-stories",
		status: "running",
	},
];

const meta = {
	title: "voice/VoiceTranscript",
	component: VoiceTranscript,
	parameters: { fullBleed: true },
	args: { entries: CONVERSATION },
	render: (args) => (
		<View className="w-full">
			<VoiceTranscript {...args} />
		</View>
	),
} satisfies Meta<typeof VoiceTranscript>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Conversation: Story = {};

/** Words still being transcribed are dimmed on both sides. */
export const StillTranscribing: Story = {
	args: {
		entries: [
			{
				id: "1",
				role: "user",
				text: "Open the pricing page and",
				final: false,
			},
			{
				id: "2",
				role: "assistant",
				text: "Opening the pricing page now. It was last",
				final: false,
			},
		],
	},
};

/** A tool call that failed between two messages. */
export const ToolFailed: Story = {
	args: {
		entries: [
			{
				id: "1",
				role: "user",
				text: "Restart the api workspace.",
				final: true,
			},
			{
				id: "2",
				role: "tool",
				name: "restart_workspace",
				subject: "api",
				status: "failed",
			},
			{
				id: "3",
				role: "assistant",
				text: "I could not restart it: the host is offline.",
				final: true,
			},
		],
	},
};

/** A tool row whose subject is wider than the screen. */
export const LongToolSubject: Story = {
	args: {
		entries: [
			{
				id: "1",
				role: "user",
				text: "What did the relay agent say?",
				final: true,
			},
			{
				id: "2",
				role: "tool",
				name: "read_session",
				subject:
					"Fix the relay reconnect loop when the host sleeps on a metered network",
				status: "done",
			},
		],
	},
};
