import type { Meta, StoryObj } from "@storybook/react-vite";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { useThemeStore } from "renderer/stores/theme";
import { darkTheme } from "shared/themes";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { RailUsageRing } from "./RailUsageRing";

useThemeStore.setState({ activeTheme: darkTheme });

const NOW = Date.parse("2026-11-25T16:00:00.000Z");
const HOUR_MS = 60 * 60_000;

const window = {
	id: "monthly",
	label: "Monthly",
	usedPercent: 35,
	resetsAt: new Date(NOW + 23 * 24 * HOUR_MS),
	spentUsd: 7,
	limitUsd: 20,
};

const fiveHour = {
	id: "five_hour",
	label: "5-hour",
	usedPercent: 82,
	resetsAt: new Date(NOW + 2 * HOUR_MS),
};
const weekly = {
	id: "seven_day",
	label: "Weekly",
	usedPercent: 40,
	resetsAt: new Date(NOW + 4 * 24 * HOUR_MS),
};

const workAccount = {
	agent: "claude",
	credentialKind: "subscription",
	accountKey: "system",
	sourceLabel: "~/.claude",
	email: "work@example.com",
	plan: "Max",
	status: "ok",
	statusDetail: null,
	windows: [fiveHour, weekly],
	creditsBalance: null,
	extraUsage: null,
	selection: null,
	isDefault: true,
	fetchedAt: new Date(NOW),
} satisfies UsageAccount;

const meta = {
	component: RailUsageRing,
	beforeEach: () => freezeTime(new Date(NOW)),
	args: {
		onOpen: fn(),
		entry: {
			account: {
				agent: "pdev",
				accountKey: "pdev",
				email: null,
				label: null,
				plan: null,
				windows: [window],
			},
			name: null,
			rings: [window],
			others: [],
		},
	},
	decorators: [
		(Story) => (
			<div className="flex h-40 items-end p-4">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof RailUsageRing>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pdev: Story = {
	play: async ({ canvasElement }) => {
		const ring = within(canvasElement).getByRole("button", {
			name: "pdev quota used: Monthly 35%. Open usage settings",
		});
		await userEvent.hover(ring);
		const page = within(canvasElement.ownerDocument.body);
		const label = await page.findByText("Monthly");
		await waitFor(() => expect(label).toBeVisible());
	},
};

/** Two windows draw two rings; the card names the signed-in account and its plan. */
export const TwoRingsWithAccount: Story = {
	args: {
		entry: {
			account: workAccount,
			name: "work@example.com",
			rings: [fiveHour, weekly],
			others: [],
		},
	},
	play: async ({ canvasElement }) => {
		const ring = within(canvasElement).getByRole("button", {
			name: "Claude Code · work@example.com quota used: 5-hour 82%, Weekly 40%. Open account settings",
		});
		await userEvent.hover(ring);
		const page = within(canvasElement.ownerDocument.body);
		const email = await page.findByText("work@example.com");
		await waitFor(() => expect(email).toBeVisible());
	},
};

/** A provider with several accounts lists each of them in the card; each opens its account. */
export const SeveralAccounts: Story = {
	args: {
		entry: {
			account: workAccount,
			name: "work@example.com",
			rings: [fiveHour, weekly],
			others: [
				{
					account: {
						...workAccount,
						accountKey: "router:personal",
						email: "personal@example.com",
						plan: "Pro",
						isDefault: false,
						windows: [{ ...weekly, usedPercent: 7 }],
					},
					name: "personal@example.com",
				},
			],
		},
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button"));
		const page = within(canvasElement.ownerDocument.body);
		const other = await page.findByText("personal@example.com");
		await waitFor(() => expect(other).toBeVisible());
		expect(page.getByText("work@example.com")).toBeVisible();
		expect(page.getByText("7%")).toBeVisible();
		expect(page.getByText("2 accounts")).toBeVisible();
		const work = page.getByRole("button", { name: /^work@example\.com/ });
		const personal = page.getByRole("button", {
			name: /^personal@example\.com/,
		});
		expect(within(work).getAllByText("Default")).not.toHaveLength(0);
		expect(within(personal).queryByText("Default")).toBeNull();
		await userEvent.click(other);
		await expect(args.onOpen).toHaveBeenCalledWith("router:personal");
		await userEvent.click(
			page.getByRole("button", {
				name: "Manage accounts in Settings → Agents",
			}),
		);
		await expect(args.onOpen).toHaveBeenLastCalledWith();
	},
};

/** A managed account and a local login can be the same subscription. */
export const ManagedAndLocalLogin: Story = {
	args: {
		entry: {
			account: workAccount,
			name: "work@example.com",
			rings: [fiveHour, weekly],
			others: [
				{
					account: {
						...workAccount,
						accountKey: "router:work",
						isDefault: false,
					},
					name: "work@example.com",
				},
			],
		},
	},
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button"));
		const page = within(canvasElement.ownerDocument.body);
		const tag = await page.findByText("Managed");
		await waitFor(() => expect(tag).toBeVisible());
		const [local, managed] = page.getAllByRole("button", {
			name: /^work@example\.com/,
		});
		expect(within(local).queryByText("Managed")).toBeNull();
		expect(within(managed).getByText("Managed")).toBeVisible();
	},
};

/** With both accounts pinned, each has its own ring and no other accounts to list. */
export const PinnedManagedAccount: Story = {
	args: {
		entry: {
			account: { ...workAccount, accountKey: "router:work" },
			name: "work@example.com",
			rings: [fiveHour, weekly],
			others: [],
		},
	},
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button"));
		const page = within(canvasElement.ownerDocument.body);
		const tag = await page.findByText("Managed");
		await waitFor(() => expect(tag).toBeVisible());
	},
};

/** An account without an email shows the name the person typed. */
export const AccountWithoutEmail: Story = {
	args: {
		entry: {
			account: {
				agent: "claude",
				credentialKind: "subscription",
				accountKey: "router:personal",
				sourceLabel: "…QAAA",
				label: "personal",
				email: null,
				plan: null,
				status: "ok",
				statusDetail: null,
				windows: [
					weekly,
					{
						...weekly,
						id: "weekly_scoped:Fable",
						label: "Weekly · Fable",
						usedPercent: 101,
					},
				],
				creditsBalance: null,
				extraUsage: null,
				selection: null,
				isDefault: true,
				fetchedAt: new Date(NOW),
			},
			name: "personal",
			rings: [weekly],
			others: [],
		},
	},
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", {
				name: /Claude Code · personal/,
			}),
		);
		const page = within(canvasElement.ownerDocument.body);
		const name = await page.findByText("personal");
		await waitFor(() => expect(name).toBeVisible());
		await expect(page.getByText("100%")).toBeVisible();
		await expect(page.queryByText("101%")).toBeNull();
	},
};
