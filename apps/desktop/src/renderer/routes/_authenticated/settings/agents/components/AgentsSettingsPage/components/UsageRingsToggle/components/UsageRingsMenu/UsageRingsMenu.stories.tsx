import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { railUsageAccounts } from "renderer/routes/_authenticated/utils/railUsageAccounts";
import { DEFAULT_RAIL_USAGE } from "renderer/stores/settings";
import { useThemeStore } from "renderer/stores/theme";
import { darkTheme } from "shared/themes";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { UsageRingsMenu } from "./UsageRingsMenu";

useThemeStore.setState({ activeTheme: darkTheme });

const work: UsageAccount = {
	agent: "claude",
	credentialKind: "subscription",
	accountKey: "router:work",
	sourceLabel: "work",
	email: "dev@studio.example",
	plan: "Team",
	status: "ok",
	statusDetail: null,
	windows: [
		{ id: "five_hour", label: "5-hour", usedPercent: 26, resetsAt: null },
	],
	creditsBalance: null,
	extraUsage: null,
	selection: null,
	isDefault: true,
	fetchedAt: new Date(0),
};
const personal = {
	...work,
	accountKey: "router:personal",
	email: "dev@example.com",
	plan: "Max",
	isDefault: false,
};

const meta = {
	component: UsageRingsMenu,
	render: function Interactive(args) {
		const [preferences, setPreferences] = useState(args.preferences);
		return (
			<UsageRingsMenu
				{...args}
				preferences={preferences}
				onChange={(next) => {
					setPreferences(next);
					args.onChange(next);
				}}
			/>
		);
	},
	args: {
		loading: false,
		accounts: [
			work,
			personal,
			{ ...work, agent: "codex", accountKey: "codex" },
			{
				...work,
				agent: "agy",
				accountKey: "agy",
				windows: [
					{ id: "gemini-5h", label: "Session", usedPercent: 0, resetsAt: null },
				],
			},
			{ ...work, agent: "grok", accountKey: "grok", status: "signed_out" },
			{ ...work, agent: "opencode", accountKey: "opencode", windows: [] },
		],
		showPdev: true,
		hideEmails: false,
		disabled: false,
		preferences: DEFAULT_RAIL_USAGE,
		onChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="flex w-80 justify-end p-2">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof UsageRingsMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openMenu(canvasElement: HTMLElement) {
	await userEvent.click(within(canvasElement).getByRole("button"));
	const menu = await within(canvasElement.ownerDocument.body).findByRole(
		"dialog",
	);
	await waitFor(() => expect(menu).toBeVisible());
	return within(menu);
}

export const Closed: Story = {};

export const PartialSelection: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		const claude = menu.getByRole("checkbox", { name: "Claude Code" });
		await expect(claude).toBePartiallyChecked();
		await expect(
			menu.queryByRole("checkbox", { name: /Grok|OpenCode/ }),
		).toBeNull();
		const toggle = menu.getByRole("button", { name: "Claude Code" });
		await userEvent.click(toggle);
		await expect(menu.queryByRole("group", { name: "Claude Code" })).toBeNull();
		await expect(claude).toBePartiallyChecked();
		await userEvent.click(toggle);
		await userEvent.unhover(toggle);
	},
};

export const RestoreSelection: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		const claude = menu.getByRole("checkbox", { name: "Claude Code" });
		await userEvent.click(menu.getByText("dev@example.com"));
		await expect(claude).toBeChecked();
		await userEvent.click(menu.getByText("dev@studio.example"));
		await expect(claude).toBePartiallyChecked();
		await userEvent.click(claude);
		await expect(claude).not.toBeChecked();
		await expect(menu.queryByText("dev@example.com")).toBeNull();
		await userEvent.click(claude);
		await expect(
			menu.getByRole("checkbox", { name: /dev@example.com/ }),
		).toBeChecked();
		await expect(
			menu.getByRole("checkbox", { name: /dev@studio.example/ }),
		).not.toBeChecked();
		await userEvent.unhover(claude);
	},
};

export const MultipleAccounts: Story = {
	play: async ({ canvasElement, args }) => {
		const menu = await openMenu(canvasElement);
		await userEvent.click(
			menu.getByRole("checkbox", { name: /dev@example.com/ }),
		);
		await expect(args.onChange).toHaveBeenCalledWith({
			customized: true,
			hiddenProviders: ["grok", "agy", "opencode", "pdev"],
			selectedAccounts: { claude: [expect.any(String), expect.any(String)] },
		});
		const pdev = menu.getByRole("checkbox", { name: "pdev" });
		await userEvent.click(pdev);
		await expect(args.onChange).toHaveBeenLastCalledWith({
			customized: true,
			hiddenProviders: ["grok", "agy", "opencode"],
			selectedAccounts: { claude: [expect.any(String), expect.any(String)] },
		});
		await userEvent.click(pdev);
		await userEvent.unhover(pdev);
	},
};

export const HiddenEmails: Story = {
	args: { hideEmails: true, showPdev: false },
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(menu.queryByText(/@/)).toBeNull();
		await expect(menu.queryByRole("checkbox", { name: "pdev" })).toBeNull();
	},
};

export const Unavailable: Story = {
	args: { accounts: [], showPdev: false },
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(menu.queryByRole("checkbox")).toBeNull();
		await expect(menu.getByText("Usage unavailable")).toBeVisible();
	},
};

export const Disabled: Story = { args: { disabled: true } };

export const SharedEmail: Story = {
	args: { accounts: [work, { ...personal, email: work.email }] },
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(
			menu.getByRole("checkbox", { name: /dev@studio.example.*Max/ }),
		).not.toBeChecked();
	},
};

export const UnavailableSelection: Story = {
	args: {
		accounts: [work, personal],
		preferences: {
			hiddenProviders: [],
			selectedAccounts: {
				claude: [
					"offline",
					...railUsageAccounts([work], "claude").map((choice) => choice.id),
				],
			},
		},
	},
	play: async ({ canvasElement, args }) => {
		const menu = await openMenu(canvasElement);
		await userEvent.click(menu.getByText("dev@example.com"));
		await expect(args.onChange).toHaveBeenLastCalledWith({
			customized: true,
			hiddenProviders: [],
			selectedAccounts: { claude: expect.arrayContaining(["offline"]) },
		});
	},
};

const fullList = Array.from({ length: 16 }, (_, index) => ({
	...work,
	accountKey: `router:studio-${index}`,
	email: `studio-${index}@example.com`,
	isDefault: index === 0,
}));

export const ReservedSlot: Story = {
	args: {
		accounts: fullList,
		preferences: {
			hiddenProviders: [],
			selectedAccounts: {
				claude: [
					"offline",
					...railUsageAccounts(fullList.slice(0, -1), "claude").map(
						({ id }) => id,
					),
				],
			},
		},
	},
	play: async ({ canvasElement, args }) => {
		const menu = await openMenu(canvasElement);
		const last = menu.getByRole("checkbox", { name: /studio-15@/ });
		await expect(last).toBeDisabled();
		await userEvent.click(menu.getByText("studio-0@example.com"));
		await expect(last).toBeEnabled();
		await userEvent.click(last);
		await expect(args.onChange).toHaveBeenLastCalledWith({
			customized: true,
			hiddenProviders: [],
			selectedAccounts: { claude: expect.arrayContaining(["offline"]) },
		});
	},
};

const local = { ...work, accountKey: "local", quotaIdentity: "studio" };
const merged = { ...work, login: local };
const personalId = railUsageAccounts([personal], "claude")[0].id;

export const LinkedSelection: Story = {
	args: {
		accounts: [merged, personal],
		preferences: {
			hiddenProviders: [],
			selectedAccounts: {
				claude: [railUsageAccounts([local], "claude")[0].id, personalId],
			},
		},
	},
	play: async ({ canvasElement, args }) => {
		const menu = await openMenu(canvasElement);
		const linked = menu.getByRole("checkbox", { name: /dev@studio.example/ });
		await expect(linked).toBeChecked();
		await userEvent.click(linked);
		await expect(args.onChange).toHaveBeenLastCalledWith({
			customized: true,
			hiddenProviders: [],
			selectedAccounts: { claude: [personalId] },
		});
	},
};

export const ChooseMoreProviders: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		const codex = menu.getByRole("checkbox", { name: "Codex" });
		const agy = menu.getByRole("checkbox", { name: "Antigravity" });
		const pdev = menu.getByRole("checkbox", { name: "pdev" });
		await expect(codex).toBeChecked();
		await expect(agy).not.toBeChecked();
		await expect(pdev).not.toBeChecked();
		await userEvent.click(codex);
		await expect(agy).not.toBeChecked();
		await userEvent.click(codex);
		await userEvent.click(agy);
		await userEvent.click(pdev);
		await expect(agy).toBeChecked();
		await expect(pdev).toBeChecked();
		await userEvent.click(
			menu.getByRole("button", { name: "Reset to defaults" }),
		);
		await expect(codex).toBeChecked();
		await expect(agy).not.toBeChecked();
		await expect(pdev).not.toBeChecked();
	},
};
