import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import {
	HOST_USAGE_QUOTA_QUERY_KEY,
	type UsageAccount,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { UsageLimitNotice } from "./UsageLimitNotice";

const NOW = new Date("2026-12-04T20:00:00.000Z").getTime();
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function account(
	selection: string | null,
	email: string | null,
	usedPercent: number,
): UsageAccount {
	return {
		agent: "claude",
		credentialKind: "subscription",
		accountKey: selection ?? "system",
		sourceLabel: selection ?? "~/.claude",
		email,
		plan: "Max",
		status: "ok",
		statusDetail: null,
		windows: [
			{
				id: "five_hour",
				label: "5-hour",
				usedPercent,
				resetsAt: new Date(NOW + 2 * HOUR_MS),
			},
		],
		creditsBalance: null,
		extraUsage: null,
		selection,
		isDefault: selection === null,
		fetchedAt: new Date(NOW),
	};
}

const ACCOUNTS = [
	account(null, "work@example.com", 100),
	account("/profiles/personal", "personal@example.com", 32),
];

const LONG_EMAIL =
	"a.person.with.a.very.long.address.for.work.and.side.projects@subdomain.example.com";

const meta = {
	component: UsageLimitNotice,
	beforeEach: () => freezeTime(new Date(NOW)),
	decorators: [
		(Story, { parameters }) => {
			const [client] = useState(() => {
				const queryClient = new QueryClient();
				queryClient.setQueryData(
					[...HOST_USAGE_QUOTA_QUERY_KEY, null],
					parameters.accounts ?? [],
				);
				queryClient.setQueryData(["host-agent-router", "accounts", null], {
					accounts: parameters.routerAccounts ?? [],
					localDefaultAgents: ["claude"],
				});
				return queryClient;
			});
			return (
				<QueryClientProvider client={client}>
					<div
						className="rounded-xl border"
						data-testid="frame"
						style={{ width: parameters.paneWidth ?? 640 }}
					>
						<Story />
					</div>
				</QueryClientProvider>
			);
		},
	],
	args: {
		limit: {
			hitAtMs: NOW - 10 * MINUTE_MS,
			resetsAtMs: NOW + 2 * HOUR_MS,
			window: "five_hour",
		},
		modelLabel: "Sonnet 5.5",
		onRespond: fn(),
	},
} satisfies Meta<typeof UsageLimitNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const Waiting: Story = {
	play: async ({ args, canvasElement }) => {
		const resume = within(canvasElement).getByRole("button", {
			name: i18n._(msg({ message: "Resume at reset" })),
		});
		await expectReachableByTab(resume, 3);
		await userEvent.keyboard("{Enter}");
		await expect(args.onRespond).toHaveBeenCalledWith("resume_at_reset");
	},
};

export const ResumeArmed: Story = {
	args: {
		limit: {
			hitAtMs: NOW - 10 * MINUTE_MS,
			resetsAtMs: NOW + 2 * HOUR_MS,
			resumeAtReset: true,
			window: "seven_day",
		},
	},
};

export const ResumingCountdown: Story = {
	args: {
		limit: {
			hitAtMs: NOW - 5 * HOUR_MS,
			resetsAtMs: NOW - MINUTE_MS,
			resumeAtReset: true,
			resumesAtMs: NOW + 42_000,
			window: "five_hour",
		},
	},
};

export const LimitReset: Story = {
	args: {
		limit: {
			hitAtMs: NOW - 5 * HOUR_MS,
			resetsAtMs: NOW - MINUTE_MS,
			window: "seven_day_opus",
		},
		modelLabel: "Opus 5.5",
	},
};

export const NoResetKnown: Story = {
	args: { limit: { hitAtMs: NOW }, modelLabel: undefined },
};

export const ExtraUsage: Story = {
	args: {
		limit: {
			hitAtMs: NOW,
			resetsAtMs: NOW + 26 * HOUR_MS,
			window: "overage",
		},
	},
};

export const UnknownWindow: Story = {
	args: {
		limit: {
			hitAtMs: NOW,
			resetsAtMs: NOW + 90 * MINUTE_MS,
			window: "per_minute_tokens",
		},
	},
};

export const AccountMenu: Story = {
	parameters: { accounts: ACCOUNTS },
	args: {
		accountSwitch: {
			agent: "claude",
			hostUrl: null,
			sessionAccount: {
				agent: "claude",
				selection: null,
				credentialKind: "subscription",
				identity: "work",
				email: "work@example.com",
			},
			onSwitch: fn(async () => {}),
		},
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Switch account" })),
			}),
		);
		const menu = within(document.body);
		await waitFor(() =>
			expect(
				menu.getByRole("menuitem", { name: /personal@example.com/ }),
			).toBeVisible(),
		);
		await expect(
			menu.getByRole("menuitem", { name: /work@example.com/ }),
		).toHaveAttribute("aria-disabled", "true");
	},
};

/** Router accounts are offered next to the logins on this machine. */
export const AccountMenuWithRouterAccounts: Story = {
	...AccountMenu,
	parameters: {
		accounts: ACCOUNTS,
		routerAccounts: [
			{
				id: "personal",
				agent: "claude",
				kind: "subscription",
				provider: "anthropic",
				label: "personal",
				email: null,
				plan: null,
				hint: "…QAAA",
				isDefault: true,
				priority: 1,
				status: "ok",
				statusDetail: null,
				quota: [
					{ id: "seven_day", label: "Weekly", usedPercent: 49, resetsAt: null },
				],
				quotaAt: null,
				expiresAt: null,
				lastUsedAt: null,
				createdAt: "2026-11-01T00:00:00.000Z",
			},
			{
				id: "cloud",
				agent: "claude",
				kind: "subscription",
				provider: "anthropic",
				label: "cloud",
				email: null,
				plan: null,
				hint: "…BAAA",
				isDefault: false,
				priority: 2,
				status: "limit_reached",
				statusDetail: null,
				quota: [
					{
						id: "seven_day",
						label: "Weekly",
						usedPercent: 101,
						resetsAt: null,
					},
				],
				quotaAt: null,
				expiresAt: null,
				lastUsedAt: null,
				createdAt: "2026-11-02T00:00:00.000Z",
			},
		],
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Switch account" })),
			}),
		);
		const menu = within(document.body);
		const routerRow = await menu.findByRole("menuitem", {
			name: /^personal(?!@)/,
		});
		await waitFor(() => expect(routerRow).toBeVisible());
		await expect(routerRow).not.toHaveAttribute("aria-disabled");
		await expect(routerRow).not.toHaveTextContent("…QAAA");
		const fullRow = menu.getByRole("menuitem", { name: /^cloud/ });
		await expect(fullRow).toHaveTextContent("100%");
		await expect(fullRow).not.toHaveTextContent("101%");
		await expect(
			menu.getByRole("menuitem", { name: /work@example.com/ }),
		).toHaveAttribute("aria-disabled", "true");
	},
};

export const AccountMenuNoAccounts: Story = {
	args: { accountSwitch: { agent: "codex", hostUrl: null } },
};

export const LongEmailAndModel: Story = {
	parameters: { accounts: ACCOUNTS },
	args: {
		modelLabel:
			"claude-sonnet-5-5-20261201-extended-context-preview-with-a-long-identifier",
		accountSwitch: {
			agent: "claude",
			hostUrl: null,
			sessionAccount: {
				agent: "claude",
				selection: null,
				credentialKind: "subscription",
				identity: "work",
				email: LONG_EMAIL,
			},
		},
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Narrow: Story = {
	parameters: { accounts: ACCOUNTS, paneWidth: 320 },
	args: LongEmailAndModel.args,
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Wide: Story = {
	parameters: { accounts: ACCOUNTS, paneWidth: 896 },
	args: AccountMenu.args,
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};
