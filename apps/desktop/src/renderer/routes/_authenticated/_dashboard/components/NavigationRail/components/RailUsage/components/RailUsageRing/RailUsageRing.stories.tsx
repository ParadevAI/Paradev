import type { Meta, StoryObj } from "@storybook/react-vite";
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
			rings: [window],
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
			account: {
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
			},
			rings: [fiveHour, weekly],
		},
	},
	play: async ({ canvasElement }) => {
		const ring = within(canvasElement).getByRole("button", {
			name: "Claude Code quota used: 5-hour 82%, Weekly 40%. Open usage settings",
		});
		await userEvent.hover(ring);
		const page = within(canvasElement.ownerDocument.body);
		const email = await page.findByText("work@example.com");
		await waitFor(() => expect(email).toBeVisible());
	},
};

const nearlySpent = { ...window, usedPercent: 93, spentUsd: 18.6 };

/** A nearly spent window leaves a gap the size of the share that is left. */
export const NearlySpent: Story = {
	args: {
		entry: {
			account: { ...meta.args.entry.account, windows: [nearlySpent] },
			rings: [nearlySpent],
		},
	},
	play: async ({ canvasElement }) => {
		const arc = canvasElement.querySelector("circle[stroke-dasharray]");
		await expect(arc?.getAttribute("stroke-dasharray")).toBe("93 100");
		await expect(arc?.getAttribute("stroke-linecap")).toBeNull();
	},
};
