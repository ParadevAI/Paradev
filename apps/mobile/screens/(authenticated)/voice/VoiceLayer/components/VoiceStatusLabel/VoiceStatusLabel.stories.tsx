import type { Meta, StoryObj } from "@storybook/react-native";
import { VoiceStatusLabel } from "./VoiceStatusLabel";

const meta = {
	title: "voice/VoiceStatusLabel",
	component: VoiceStatusLabel,
	args: {
		status: "listening",
		muted: false,
		className: "text-[15px] font-semibold",
	},
} satisfies Meta<typeof VoiceStatusLabel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Listening: Story = {};

export const Connecting: Story = { args: { status: "connecting" } };

export const Thinking: Story = { args: { status: "thinking" } };

export const Speaking: Story = { args: { status: "speaking" } };

export const Reconnecting: Story = { args: { status: "reconnecting" } };

export const Ended: Story = { args: { status: "ended" } };

/** Muted while listening reads "Muted". */
export const Muted: Story = { args: { muted: true } };
