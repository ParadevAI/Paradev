import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { AppSidebar } from "./AppSidebar";
import { ONE_ORGANIZATION, TEAM_PLAN, withCloudUsageFlag } from "./fixtures";

const meta = {
	title: "Dashboard/App sidebar",
	component: AppSidebar,
	decorators: [
		withCloudUsageFlag(true),
		(Story) => (
			<div className="flex h-screen w-full flex-row bg-background">
				<Story />
				<main className="flex-1" />
			</div>
		),
	],
	parameters: webParameters({
		pathname: "/settings/billing",
		trpc: {
			"user.myOrganizations": ONE_ORGANIZATION,
			"billing.activePlan": TEAM_PLAN,
		},
	}),
} satisfies Meta<typeof AppSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Desktop: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("link", { name: "Billing" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		await expect(
			await canvas.findByRole("link", { name: "Cloud usage" }),
		).toBeVisible();
		await expect(await canvas.findByText("Northwind Labs")).toBeVisible();
		await expect(await canvas.findByText("Team")).toBeVisible();
	},
};
