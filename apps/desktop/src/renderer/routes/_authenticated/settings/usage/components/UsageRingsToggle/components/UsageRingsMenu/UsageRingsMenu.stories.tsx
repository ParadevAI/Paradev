import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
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
		accounts: [work, personal],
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
		"menu",
	);
	await waitFor(() => expect(menu).toBeVisible());
	return within(menu);
}

export const MultipleAccounts: Story = {
	play: async ({ canvasElement, args }) => {
		const menu = await openMenu(canvasElement);
		await userEvent.click(
			menu.getByRole("menuitemcheckbox", { name: /dev@example.com/ }),
		);
		await expect(args.onChange).toHaveBeenCalledWith({
			hiddenProviders: [],
			selectedAccounts: { claude: [expect.any(String), expect.any(String)] },
		});
		const pdev = menu.getByRole("menuitemcheckbox", { name: "pdev" });
		await userEvent.click(pdev);
		await expect(args.onChange).toHaveBeenLastCalledWith({
			hiddenProviders: ["pdev"],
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
		await expect(
			menu.queryByRole("menuitemcheckbox", { name: "pdev" }),
		).toBeNull();
	},
};

export const Disabled: Story = { args: { disabled: true } };
