import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { expect, within } from "storybook/test";
import { OtherAgentLogins } from "./OtherAgentLogins";

const grokAccount: UsageAccount = {
	agent: "grok",
	accountKey: "grok-default",
	credentialKind: "subscription",
	sourceLabel: "~/.grok",
	email: "alex@example.com",
	plan: null,
	status: "ok",
	statusDetail: null,
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 42, resetsAt: null },
	],
	creditsBalance: null,
	extraUsage: null,
	selection: null,
	isDefault: true,
	fetchedAt: new Date("2026-11-01T12:00:00Z"),
};

const opencodeAccount: UsageAccount = {
	...grokAccount,
	agent: "opencode",
	accountKey: "opencode-default",
	sourceLabel: "~/.local/share/opencode",
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 8, resetsAt: null },
	],
};

const claudeAccount: UsageAccount = {
	...grokAccount,
	agent: "claude",
	accountKey: "claude-default",
	sourceLabel: "Keychain",
};

const meta = {
	component: OtherAgentLogins,
	args: {
		accounts: [claudeAccount, grokAccount, opencodeAccount],
		isPending: false,
	},
} satisfies Meta<typeof OtherAgentLogins>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ListsUnmanagedAgents: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Other agents on this computer"),
		).toBeVisible();
		await expect(canvas.getByText("OpenCode")).toBeVisible();
		await expect(canvas.queryByText("Claude Code")).toBeNull();
	},
};

export const OnlyManagedAgents: Story = {
	args: { accounts: [claudeAccount] },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe("");
	},
};
