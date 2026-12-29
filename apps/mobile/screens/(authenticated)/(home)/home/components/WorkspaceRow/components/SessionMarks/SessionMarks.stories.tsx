import type { Meta, StoryObj } from "@storybook/react-native";
import { SessionMarks } from "./SessionMarks";

const sessions = (...agentIds: (string | null)[]) =>
	agentIds.map((agentId, index) => ({ terminalId: `t${index}`, agentId }));

const meta = {
	title: "home/SessionMarks",
	component: SessionMarks,
	args: { sessions: sessions("claude") },
} satisfies Meta<typeof SessionMarks>;

export default meta;

type Story = StoryObj<typeof meta>;

export const One: Story = {};

export const Three: Story = {
	args: { sessions: sessions("claude", "codex", "gemini") },
};

/** Past three marks, the rest is a count. */
export const Overflow: Story = {
	args: {
		sessions: sessions("claude", "codex", "gemini", "claude", "opencode"),
	},
};

/** A plain shell has no agent. */
export const Shell: Story = { args: { sessions: sessions(null) } };
