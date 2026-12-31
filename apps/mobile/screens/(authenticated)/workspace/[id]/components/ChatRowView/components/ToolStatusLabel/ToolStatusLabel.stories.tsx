import type { Meta, StoryObj } from "@storybook/react-native";
import { ToolStatusLabel } from "./ToolStatusLabel";

const meta = {
	title: "workspace/ToolStatusLabel",
	component: ToolStatusLabel,
	args: { status: "failed" },
} satisfies Meta<typeof ToolStatusLabel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const Denied: Story = { args: { status: "declined" } };

export const Stopped: Story = { args: { status: "canceled" } };
