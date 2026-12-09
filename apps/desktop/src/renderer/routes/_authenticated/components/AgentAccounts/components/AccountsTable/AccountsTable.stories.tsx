import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { expect, within } from "storybook/test";
import { AccountsTable } from "./AccountsTable";

const personalAccount: UsageAccount = {
	agent: "claude",
	accountKey: "personal",
	credentialKind: "subscription",
	sourceLabel: "Keychain",
	email: "alex@example.com",
	plan: "max",
	status: "ok",
	statusDetail: null,
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 86, resetsAt: null },
		{
			id: "seven_day_fable",
			label: "Weekly · Fable",
			usedPercent: 100,
			resetsAt: null,
		},
	],
	creditsBalance: null,
	extraUsage: null,
	selection: null,
	isDefault: false,
	fetchedAt: new Date("2026-11-01T12:00:00Z"),
};

const workAccount: UsageAccount = {
	...personalAccount,
	accountKey: "work",
	sourceLabel: "~/.claude-work",
	email: "alex@work.example",
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 55, resetsAt: null },
		{
			id: "seven_day_fable",
			label: "Weekly · Fable",
			usedPercent: 76,
			resetsAt: null,
		},
	],
	selection: "~/.claude-work",
	isDefault: true,
};

const meta = {
	component: AccountsTable,
	args: {
		agent: "claude",
		accounts: [personalAccount, workAccount],
	},
} satisfies Meta<typeof AccountsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LastAccountFocused: Story = {
	args: { focusedAccountKey: workAccount.accountKey },
	play: async ({ canvasElement }) => {
		const toggle = within(canvasElement).getByRole("button", {
			name: "Show details",
			expanded: true,
		});
		const row = toggle.closest("[tabindex]");
		const table = row?.parentElement;
		if (!row || !table) throw new Error("Expected the expanded account row");

		const rowStyle = getComputedStyle(row);
		const tableStyle = getComputedStyle(table);
		await expect(parseFloat(rowStyle.borderBottomLeftRadius)).toBe(
			parseFloat(tableStyle.borderBottomLeftRadius) -
				parseFloat(tableStyle.borderBottomWidth),
		);
		await expect(rowStyle.borderBottomRightRadius).toBe(
			rowStyle.borderBottomLeftRadius,
		);
	},
};
