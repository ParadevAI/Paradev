import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { PlanMenuItem } from "./PlanMenuItem";

const meta = {
	component: PlanMenuItem,
	args: { planLabel: "Team" },
	decorators: [
		(Story, { parameters }) => {
			const usage = [...(parameters.usageResponses ?? [parameters.usage])];
			return (
				<StoryRouter>
					<StoryCloudTrpcProvider
						answers={{
							"billing.cloudUsage": () =>
								usage.length > 1 ? usage.shift() : (usage[0] ?? null),
						}}
					>
						<DropdownMenu defaultOpen>
							<DropdownMenuTrigger>Organization menu</DropdownMenuTrigger>
							<DropdownMenuContent className="w-56">
								<Story />
							</DropdownMenuContent>
						</DropdownMenu>
					</StoryCloudTrpcProvider>
				</StoryRouter>
			);
		},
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
		const item = await within(document.body).findByRole("menuitem", {
			name: "Enterprise plan",
		});
		await waitFor(() => expect(item).toHaveAttribute("aria-busy", "false"));
		await expect(item).toHaveAccessibleName("Enterprise plan");
	},
};

export const Reopened: Story = {
	parameters: {
		usageResponses: [
			{ includedGbMinutes: 12000, usedGbMinutes: 1440 },
			{ includedGbMinutes: 24000, usedGbMinutes: 1440 },
		],
	},
	play: async () => {
		const page = within(document.body);
		const item = await page.findByRole("menuitem", {
			name: "Team plan 12% used",
		});
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(item).not.toBeInTheDocument());
		await userEvent.click(
			await page.findByRole("button", { name: "Organization menu" }),
		);
		await page.findByRole("menuitem", { name: "Team plan 6% used" });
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
