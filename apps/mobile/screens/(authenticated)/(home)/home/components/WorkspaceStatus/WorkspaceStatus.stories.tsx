import type { Meta, StoryObj } from "@storybook/react-native";
import { WorkspaceStatus } from "./WorkspaceStatus";

const meta = {
	title: "home/WorkspaceStatus",
	component: WorkspaceStatus,
	args: { attention: null, creating: false },
} satisfies Meta<typeof WorkspaceStatus>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const LastActive: Story = {
	args: { lastActiveAt: Date.now() - 2 * 60 * 60_000 },
};

export const Creating: Story = { args: { creating: true } };

export const Working: Story = { args: { attention: "working" } };

export const NeedsInput: Story = { args: { attention: "permission" } };

export const Failed: Story = { args: { attention: "failed" } };

export const SandboxStopped: Story = {
	args: { failedLabel: "Sandbox stopped responding" },
};

export const ReadyForReview: Story = { args: { attention: "review" } };
