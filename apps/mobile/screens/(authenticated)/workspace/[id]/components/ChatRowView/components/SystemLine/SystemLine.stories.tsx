import type { Meta, StoryObj } from "@storybook/react-native";
import { SystemLine } from "./SystemLine";

const meta = {
	title: "workspace/SystemLine",
	component: SystemLine,
	args: { children: "Conversation compacted", tone: "muted" },
} satisfies Meta<typeof SystemLine>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Muted: Story = {};

export const ErrorTone: Story = {
	args: { children: "Claude Code exited with code 1", tone: "error" },
};

/** Clamped to three lines. */
export const LongText: Story = {
	args: {
		tone: "error",
		children:
			"Anthropic API returned 529: the service is overloaded. The request was retried three times over forty seconds and every attempt failed the same way, so the turn stopped here. Send the prompt again to continue from this point.",
	},
};
