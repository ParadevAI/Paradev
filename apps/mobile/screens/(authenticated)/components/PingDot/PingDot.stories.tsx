import type { Meta, StoryObj } from "@storybook/react-native";
import { PingDot } from "./PingDot";

const meta = {
	title: "shared/PingDot",
	component: PingDot,
	args: { color: "#eab308", size: 8 },
} satisfies Meta<typeof PingDot>;

export default meta;

type Story = StoryObj<typeof meta>;

/** An agent waits for permission. */
export const Permission: Story = {};

/** An agent run failed. */
export const Failed: Story = { args: { color: "#ef4444" } };
