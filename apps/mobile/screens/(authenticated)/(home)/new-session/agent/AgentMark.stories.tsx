import type { Meta, StoryObj } from "@storybook/react-native";
import { THEME } from "@/lib/theme";
import { AgentMark } from "./AgentPickerScreen";

const meta = {
	title: "home/AgentMark",
	component: AgentMark,
	args: { agentId: "claude", size: 24, color: THEME.dark.mutedForeground },
	argTypes: {
		agentId: {
			control: "select",
			options: ["claude", "codex", "gemini", "opencode", "custom-script"],
		},
	},
} satisfies Meta<typeof AgentMark>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Claude: Story = {};

export const Codex: Story = { args: { agentId: "codex" } };

/** An agent with no brand mark: a terminal glyph in its place. */
export const UnknownAgent: Story = { args: { agentId: "custom-script" } };

export const Small: Story = { args: { size: 12 } };
