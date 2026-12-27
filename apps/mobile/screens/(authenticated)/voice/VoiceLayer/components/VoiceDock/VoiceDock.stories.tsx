import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { VoiceDock } from "./VoiceDock";

const meta = {
	title: "voice/VoiceDock",
	component: VoiceDock,
	parameters: { fullBleed: true },
	args: {
		status: "listening",
		muted: false,
		focusLabel: "mobile-storybook-stories",
		onExpand: action("expand"),
		onToggleMute: action("toggle mute"),
		onEnd: action("end"),
	},
	render: (args) => (
		<View className="h-40">
			<VoiceDock {...args} />
		</View>
	),
} satisfies Meta<typeof VoiceDock>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Listening: Story = {};

export const Connecting: Story = {
	args: { status: "connecting", focusLabel: null },
};

export const Thinking: Story = { args: { status: "thinking" } };

export const Speaking: Story = { args: { status: "speaking" } };

/** Muted: the mic button fills and the label says so. */
export const Muted: Story = { args: { muted: true } };

export const Reconnecting: Story = { args: { status: "reconnecting" } };

/** Nothing in focus: the label sits alone. */
export const NoFocus: Story = { args: { focusLabel: null } };

export const LongFocusLabel: Story = {
	args: {
		focusLabel:
			"Fix the relay reconnect loop when the host sleeps on a metered network",
	},
};
