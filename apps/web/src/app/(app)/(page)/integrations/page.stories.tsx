import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { STORY_ORGANIZATION_ID } from "@/lib/storybook/fixtures";
import { webParameters } from "@/lib/storybook/story-context";
import IntegrationsPage from "./page";

const ORGANIZATION = {
	id: STORY_ORGANIZATION_ID,
	name: "Northwind Labs",
	slug: "northwind-labs",
	logo: null,
	createdAt: new Date("2025-03-02T09:00:00.000Z"),
	metadata: null,
	stripeCustomerId: "cus_northwind",
	allowedDomains: ["northwind.dev"],
	taskTracker: "linear" as const,
};

const meta = {
	title: "Integrations/Page",
	component: IntegrationsPage,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-6xl p-8">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		pathname: "/integrations",
		trpc: {
			"user.myOrganization": ORGANIZATION,
			"integration.syncAllowed": true,
		},
	}),
} satisfies Meta<typeof IntegrationsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ProPlan: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Featured")).toBeVisible();
		await waitFor(() =>
			expect(canvas.getByRole("link", { name: /Linear/ })).toHaveAttribute(
				"href",
				"/integrations/linear",
			),
		);
	},
};

export const FreePlanPaywall: Story = {
	parameters: webParameters({
		pathname: "/integrations",
		trpc: {
			"user.myOrganization": ORGANIZATION,
			"integration.syncAllowed": false,
		},
	}),
	play: async ({ canvasElement }) => {
		const linear = await within(canvasElement).findByRole("button", {
			name: /Linear/,
		});
		await userEvent.click(linear);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("dialog")).toBeVisible());
		await expect(
			body.getByText(/Track and manage tasks synced from Linear/),
		).toBeVisible();
	},
};
