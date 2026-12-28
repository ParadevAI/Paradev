import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { AccountsToolbar } from "renderer/routes/_authenticated/settings/agents/components/AccountsToolbar";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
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

const weeklyOnlyAccount: UsageAccount = {
	...workAccount,
	windows: [
		{
			id: "seven_day",
			label: "Weekly",
			usedPercent: 14,
			resetsAt: new Date("2026-11-05T15:00:00Z"),
		},
	],
};

const staleAccount: UsageAccount = {
	...personalAccount,
	status: "token_stale",
	statusDetail: "Refreshes when Claude Code next runs.",
	windows: [],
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
		if (!row) throw new Error("Expected the expanded account row");

		await expect(document.activeElement).toBe(row);
		await expect(getComputedStyle(row).boxShadow).toBe("none");
	},
};

export const StaleLogin: Story = {
	args: { accounts: [weeklyOnlyAccount, staleAccount] },
	play: async ({ canvasElement }) => {
		const status = within(canvasElement).getByText("Refreshes on next run");
		await expect(status.scrollWidth).toBeLessThanOrEqual(status.clientWidth);
		await expect(within(canvasElement).getByText("7d used")).toBeVisible();
		await expect(within(canvasElement).getByText("14%")).toBeVisible();
	},
};

const signedOutAccount: UsageAccount = {
	...personalAccount,
	accountKey: "signed-out",
	email: "alex@old.example",
	status: "signed_out",
	windows: [],
};

const rowActions = {
	onReconnect: () => {},
	onSwitchSignIn: null,
	onRename: null,
	onRemove: () => {},
	onRefresh: () => {},
	isSwitching: false,
	isRefreshing: false,
};

export const ReorderAndReconnect: Story = {
	args: {
		accounts: [workAccount, personalAccount, signedOutAccount],
		actionsFor: () => rowActions,
		onReorder: fn(),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText("Default")).toBeNull();
		await expect(
			canvas.getAllByRole("button", { name: "Reconnect" }),
		).toHaveLength(1);
		const handles = canvas.getAllByRole("button", {
			name: /^Move .* in the order$/,
		});
		await expect(handles).toHaveLength(3);
		handles[0]?.focus();
		await userEvent.keyboard(" ");
		await userEvent.keyboard("{ArrowDown}");
		await userEvent.keyboard(" ");
		await waitFor(() =>
			expect(args.onReorder).toHaveBeenCalledWith([
				expect.objectContaining({ accountKey: personalAccount.accountKey }),
				expect.objectContaining({ accountKey: workAccount.accountKey }),
				expect.objectContaining({ accountKey: signedOutAccount.accountKey }),
			]),
		);
	},
};

const onRename = fn();

export const RenameFromMenu: Story = {
	args: {
		accounts: [workAccount],
		actionsFor: () => ({ ...rowActions, onRename }),
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Account actions" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", { name: "Rename…" }),
		);
		await expect(onRename).toHaveBeenCalledTimes(1);
	},
};

const unusedAccount: UsageAccount = {
	...personalAccount,
	accountKey: "unused",
	email: "alex@fresh.example",
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 0, resetsAt: null },
		{
			id: "seven_day_fable",
			label: "Weekly · Fable",
			usedPercent: 0,
			resetsAt: null,
		},
	],
};

const nearlySpentAccount: UsageAccount = {
	...workAccount,
	accountKey: "nearly-spent",
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 94, resetsAt: null },
		{
			id: "seven_day_fable",
			label: "Weekly · Fable",
			usedPercent: 95,
			resetsAt: null,
		},
	],
};

export const UnusedAndNearlySpent: Story = {
	args: {
		accounts: [unusedAccount, nearlySpentAccount],
		focusedAccountKey: nearlySpentAccount.accountKey,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getAllByText("0%")).toHaveLength(2);
		await expect(canvas.getAllByText("94%")).toHaveLength(2);
	},
};

export const RunningAgents: Story = {
	args: {
		accounts: [workAccount, personalAccount],
		runningAgents: { count: 30, onRestart: fn() },
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Restart 30 running agents",
			}),
		);
		await expect(args.runningAgents?.onRestart).toHaveBeenCalledTimes(1);
	},
};

const unavailableAccount: UsageAccount = {
	...personalAccount,
	accountKey: "unavailable",
	email: "alex@offline.example",
	status: "unavailable",
	windows: [],
};

export const MissingQuota: Story = {
	args: {
		accounts: [
			workAccount,
			{ ...weeklyOnlyAccount, accountKey: "weekly-only", isDefault: false },
			unavailableAccount,
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("—")).toBeVisible();
		await expect(canvas.getByText("Usage unavailable")).toBeVisible();
	},
};

const routerAccount: UsageAccount = {
	...workAccount,
	accountKey: "router:cloud",
	sourceLabel: "…BAAA",
	label: "cloud",
	selection: null,
	isDefault: false,
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 63, resetsAt: null },
		{
			id: "seven_day_fable",
			label: "Weekly · Fable",
			usedPercent: 101,
			resetsAt: null,
		},
	],
};

const routerAccountWithoutEmail: UsageAccount = {
	...routerAccount,
	accountKey: "router:personal",
	sourceLabel: "…QAAA",
	label: "personal",
	email: null,
	plan: null,
	isDefault: true,
	windows: [
		{ id: "seven_day", label: "Weekly", usedPercent: 49, resetsAt: null },
	],
};

/** Router accounts: an email with the typed name under it, or the typed name alone. The credential hint is in the details. Over the limit reads 100%. */
export const RouterAccounts: Story = {
	args: {
		accounts: [routerAccount, routerAccountWithoutEmail, personalAccount],
		focusedAccountKey: routerAccount.accountKey,
		showLocalTag: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("max · cloud")).toBeVisible();
		await expect(canvas.getAllByText("…BAAA")).toHaveLength(1);
		await expect(canvas.queryByText("…QAAA")).toBeNull();
		await expect(canvas.getByText("personal")).toBeVisible();
		await expect(canvas.getAllByText("Local")).toHaveLength(1);
		await expect(canvas.getAllByText("Managed")).toHaveLength(2);
		await expect(canvas.queryByText("101%")).toBeNull();
	},
};

const codexAccount: UsageAccount = {
	...personalAccount,
	agent: "codex",
	accountKey: "codex-personal",
	sourceLabel: "~/.codex",
	plan: "plus",
	windows: [
		{ id: "five_hour", label: "5 hours", usedPercent: 12, resetsAt: null },
		{ id: "seven_day", label: "Weekly", usedPercent: 40, resetsAt: null },
	],
};

/** The Agents settings list: one table across providers, with each row's own agent icon. */
export const MixedAgents: Story = {
	args: {
		agent: undefined,
		accounts: [personalAccount, codexAccount],
		showLocalTag: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("2 accounts")).toBeVisible();
		await expect(canvas.getByText("plus · ~/.codex")).toBeVisible();
	},
};

export const ColdStart: Story = {
	args: {
		agent: undefined,
		accounts: [],
		isPending: true,
		toolbar: <AccountsToolbar isBusy onRefresh={fn()} />,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"Reading usage…",
		);
		await expect(canvas.queryByRole("button", { name: "Refresh" })).toBeNull();
		await expect(canvas.queryByRole("button", { name: /emails/ })).toBeNull();
		await expect(canvas.queryByText("0 accounts")).toBeNull();
		await expect(
			canvasElement.querySelector('[data-slot="skeleton"]'),
		).toBeVisible();
	},
};

const cachedRows = [codexAccount, personalAccount, workAccount];
const retry = fn();

export const RouterUnavailable: Story = {
	args: {
		agent: undefined,
		accounts: cachedRows,
		showLocalTag: true,
		loadFailed: true,
		reorderDisabled: true,
		toolbar: <AccountsToolbar isBusy={false} loadFailed onRefresh={retry} />,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const handles = canvas.getAllByRole("button", {
			name: /^Move .* in the order$/,
		});
		await expect(handles).toHaveLength(3);
		for (const handle of handles) await expect(handle).toBeDisabled();
		await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
		await expect(retry).toHaveBeenCalled();
	},
};

export const CachedWhileLoading: Story = {
	args: {
		agent: undefined,
		accounts: cachedRows,
		showLocalTag: true,
		isPending: true,
		reorderDisabled: true,
		toolbar: <AccountsToolbar isBusy onRefresh={fn()} />,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("3 accounts")).toBeVisible();
		await expect(canvas.queryByText("Reading usage…")).toBeNull();
		await expect(
			canvas.getByRole("button", { name: "Refresh" }),
		).toBeDisabled();
	},
};

export const ReadyToReorder: Story = {
	args: {
		agent: undefined,
		accounts: cachedRows,
		showLocalTag: true,
		onReorder: fn(),
		toolbar: <AccountsToolbar isBusy={false} onRefresh={fn()} />,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const handle of canvas.getAllByRole("button", {
			name: /^Move .* in the order$/,
		}))
			await expect(handle).toBeEnabled();
	},
};

export const MixedAgentsEmpty: Story = {
	args: { agent: undefined, accounts: [] },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"No accounts on this host. Add one and usage appears here.",
			),
		).toBeVisible();
	},
};

const grokLogin: UsageAccount = {
	...personalAccount,
	agent: "grok",
	accountKey: "~/.grok/auth.json",
	sourceLabel: "~/.grok",
	email: "kiet@example.com",
	plan: null,
	status: "token_stale",
	windows: [],
};

const agyLogin: UsageAccount = {
	...personalAccount,
	agent: "agy",
	accountKey: "agy-cli",
	sourceLabel: "Antigravity CLI",
	email: null,
	plan: null,
	windows: [
		{
			id: "session-gemini",
			label: "Session — Gemini",
			usedPercent: 0,
			resetsAt: null,
		},
		{
			id: "weekly-gemini",
			label: "Weekly — Gemini",
			usedPercent: 4,
			resetsAt: null,
		},
	],
};

const opencodeAnthropic: UsageAccount = {
	...personalAccount,
	agent: "opencode",
	accountKey: "~/.local/share/opencode/auth.json#anthropic",
	sourceLabel: "~/.local/share/opencode · Anthropic",
	email: null,
	plan: null,
	status: "token_stale",
	windows: [],
};

const opencodeOpenai: UsageAccount = {
	...opencodeAnthropic,
	accountKey: "~/.local/share/opencode/auth.json#openai",
	sourceLabel: "~/.local/share/opencode · OpenAI",
};

export const UnorderedAccountsAfterOrdered: Story = {
	args: {
		agent: undefined,
		accounts: [workAccount, personalAccount],
		unorderedAccounts: [grokLogin, agyLogin, opencodeAnthropic, opencodeOpenai],
		onReorder: fn(),
		showLocalTag: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("6 accounts")).toBeVisible();
		await expect(
			canvas.getAllByRole("button", { name: /^Move .* in the order$/ }),
		).toHaveLength(2);
		await expect(canvas.getByText("kiet@example.com")).toBeVisible();
		await expect(canvas.getByText("Antigravity CLI")).toBeVisible();
		await expect(
			canvas.getAllByText(/^~\/\.local\/share\/opencode · /),
		).toHaveLength(2);
		await expect(canvas.getAllByText("Local")).toHaveLength(6);
	},
};

export const PriorityOrder: Story = {
	decorators: [
		(Story) => (
			<div data-testid="priority">
				<Story />
			</div>
		),
	],
	args: {
		agent: undefined,
		showLocalTag: true,
		onReorder: fn(),
		actionsFor: () => rowActions,
		accounts: [
			{
				...codexAccount,
				windows: [
					{
						id: "primary",
						label: "Session (5h)",
						usedPercent: 12,
						resetsAt: null,
					},
					{ id: "secondary", label: "Weekly", usedPercent: 40, resetsAt: null },
				],
			},
			{
				...personalAccount,
				email: "personal@example.com",
				windows: [
					{ id: "five_hour", label: "Session", usedPercent: 6, resetsAt: null },
					{ id: "seven_day", label: "Weekly", usedPercent: 34, resetsAt: null },
				],
			},
			{
				...codexAccount,
				accountKey: "codex-work",
				sourceLabel: "~/.codex-2",
				email: "work@example.com",
			},
		],
	},

	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("5h used")).toBeVisible();
		await expect(canvas.getByText("7d used")).toBeVisible();
		await expect(canvas.getByText("Resets")).toBeVisible();
		await expect(
			canvas.getAllByRole("button", { name: "Account actions" }),
		).toHaveLength(3);
		await expect(canvas.queryByText("5h")).toBeNull();
	},
};

export const ManagedAndLocal: Story = {
	args: {
		agent: undefined,
		showLocalTag: true,
		onReorder: fn(),
		actionsFor: () => rowActions,
		accounts: [routerAccount, personalAccount],
	},
};
