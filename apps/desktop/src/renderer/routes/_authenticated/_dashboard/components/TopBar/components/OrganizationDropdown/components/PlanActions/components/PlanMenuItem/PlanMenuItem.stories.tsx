import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, within } from "storybook/test";
import { PlanMenuItem } from "./PlanMenuItem";

const meta = {
	component: PlanMenuItem,
	args: { planLabel: "Team" },
	decorators: [
		(Story, { parameters }) => (
			<StoryRouter>
				<StoryCloudTrpcProvider
					answers={{ "billing.cloudUsage": () => parameters.usage ?? null }}
				>
					<DropdownMenu defaultOpen>
						<DropdownMenuTrigger>Organization menu</DropdownMenuTrigger>
						<DropdownMenuContent className="w-56">
							<Story />
						</DropdownMenuContent>
					</DropdownMenu>
				</StoryCloudTrpcProvider>
			</StoryRouter>
		),
	],
} satisfies Meta<typeof PlanMenuItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithAllowance: Story = {
	parameters: { usage: { includedGbMinutes: 12000, usedGbMinutes: 1440 } },
	play: async () => {
		const item = await within(document.body).findByRole("menuitem", {
			name: "Team plan 12% used",
		});
		await expect(item).toHaveAttribute("href", "/settings/billing");
	},
};

export const Unlimited: Story = {
	args: { planLabel: "Enterprise" },
	parameters: { usage: { includedGbMinutes: null, usedGbMinutes: 4800 } },
	play: async () => {
		await within(document.body).findByRole("menuitem", {
			name: "Enterprise plan",
		});
	},
};

export const AwaitingPlan: Story = {
	args: { planLabel: null },
	play: async () => {
		const item = await within(document.body).findByRole("menuitem", {
			name: "Billing",
		});
		await expect(item).toHaveAttribute("href", "/settings/billing");
	},
};
