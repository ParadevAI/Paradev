import type { Meta, StoryObj } from "@storybook/react-vite";
import { COMPANY } from "@superset/shared/constants";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { withUpgradeAction } from "renderer/lib/storybook/StoryUpgradeAction";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PlanLimitNotice } from "./PlanLimitNotice";

const openUrl = fn();

const meta = {
	component: PlanLimitNotice,
	args: {
		children: "Your plan includes 5 environments. Archive one to make room.",
		onLeave: fn(),
	},
	decorators: [
		(Story) => (
			<StoryRouter>
				<Story />
			</StoryRouter>
		),
	],
} satisfies Meta<typeof PlanLimitNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OwnerCanUpgrade: Story = {
	play: async ({ args, canvasElement }) => {
		const upgrade = await within(canvasElement).findByRole("link", {
			name: "Upgrade to Team",
		});
		await expect(upgrade).toHaveAttribute("href", "/settings/billing/plans");
		await userEvent.click(upgrade);
		await expect(args.onLeave).toHaveBeenCalledOnce();
	},
};

export const OwnerBilledThroughStripe: Story = {
	decorators: [
		withUpgradeAction({ kind: "upgrade", planName: null, inApp: false }),
		(Story) => (
			<StoryElectronTrpcProvider answers={{ "external.openUrl": openUrl }}>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: "Upgrade your plan",
			}),
		);
		await waitFor(() =>
			expect(openUrl).toHaveBeenCalledWith(`${COMPANY.MARKETING_URL}/pricing`),
		);
	},
};

export const OwnerOnTheTopPlan: Story = {
	decorators: [withUpgradeAction({ kind: "contact" })],
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", { name: "Contact sales" });
	},
};

export const OwnerWithPlanChangePending: Story = {
	decorators: [withUpgradeAction({ kind: "manage" })],
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("link", { name: "Manage plan" }),
		).toHaveAttribute("href", "/settings/billing");
	},
};

export const NotTheOwner: Story = {
	decorators: [withUpgradeAction({ kind: "ask-owner" })],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(/Only an owner can change the plan/);
		await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
	},
};

export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="w-72">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("link", { name: "Upgrade to Team" });
		expectSoundLayout(canvasElement.firstElementChild ?? canvasElement);
	},
};
