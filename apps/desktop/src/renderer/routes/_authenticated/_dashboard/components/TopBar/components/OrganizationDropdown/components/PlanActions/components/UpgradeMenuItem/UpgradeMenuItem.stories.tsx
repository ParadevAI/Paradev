import type { Meta, StoryObj } from "@storybook/react-vite";
import { COMPANY } from "@superset/shared/constants";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { UpgradeMenuItem } from "./UpgradeMenuItem";

const openUrl = fn();

const meta = {
	component: UpgradeMenuItem,
	args: {
		tier: "free",
		provider: "autumn",
		catalog: [
			{ family: "pro", name: "Pro" },
			{ family: "team", name: "Team" },
			{ family: "ultra", name: "Ultra" },
		],
	},
	decorators: [
		(Story) => (
			<StoryRouter>
				<StoryElectronTrpcProvider answers={{ "external.openUrl": openUrl }}>
					<DropdownMenu defaultOpen>
						<DropdownMenuTrigger>Organization menu</DropdownMenuTrigger>
						<DropdownMenuContent className="w-56">
							<Story />
						</DropdownMenuContent>
					</DropdownMenu>
				</StoryElectronTrpcProvider>
			</StoryRouter>
		),
	],
} satisfies Meta<typeof UpgradeMenuItem>;

export default meta;
type Story = StoryObj<typeof meta>;

function opensPlans(name: string): Story["play"] {
	return async () => {
		const item = await within(document.body).findByRole("menuitem", { name });
		await expect(item).toHaveAttribute("href", "/settings/billing/plans");
	};
}

export const Free: Story = { play: opensPlans("Upgrade to Pro") };
export const Team: Story = {
	args: { tier: "team" },
	play: opensPlans("Upgrade to Ultra"),
};
export const UnknownPlan: Story = {
	args: { tier: "legacy" },
	play: opensPlans("Upgrade your plan"),
};
export const HighestTier: Story = {
	args: { tier: "ultra" },
	play: async () => {
		const item = await within(document.body).findByRole("menuitem", {
			name: "Contact sales",
		});
		await userEvent.click(item);
		await waitFor(() =>
			expect(openUrl).toHaveBeenCalledWith(`mailto:${COMPANY.SALES_EMAIL}`),
		);
	},
};
const opensPricing: Story["play"] = async () => {
	const item = await within(document.body).findByRole("menuitem", {
		name: "Upgrade your plan",
	});
	await userEvent.click(item);
	await waitFor(() =>
		expect(openUrl).toHaveBeenCalledWith(`${COMPANY.MARKETING_URL}/pricing`),
	);
};

export const Stripe: Story = {
	args: { provider: "stripe", catalog: undefined },
	play: opensPricing,
};
export const AwaitingProvider: Story = {
	args: { tier: null, provider: undefined, catalog: undefined },
	play: opensPricing,
};
export const EmptyCatalog: Story = {
	args: { catalog: [] },
	play: opensPricing,
};

export const Pro: Story = {
	args: { tier: "pro" },
	play: async () => {
		const link = await within(document.body).findByRole("menuitem", {
			name: "Upgrade to Team",
		});
		await expect(link).toHaveAttribute(
			"href",
			"/settings/billing/plans?highlight=team",
		);
	},
};
