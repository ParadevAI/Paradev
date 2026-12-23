import type { Meta, StoryObj } from "@storybook/react-native";
import { VoiceOrb } from "./index";

const meta = {
	title: "voice/VoiceOrb",
	component: VoiceOrb,
	args: { status: "listening", size: 120 },
} satisfies Meta<typeof VoiceOrb>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Listening: Story = {};

export const Thinking: Story = { args: { status: "thinking" } };

export const Speaking: Story = { args: { status: "speaking" } };

/** Before the session starts: no persona input is on. */
export const Idle: Story = { args: { status: "idle" } };

export const Ended: Story = { args: { status: "ended" } };

/** The size used in the dock. */
export const Small: Story = { args: { size: 40 } };
