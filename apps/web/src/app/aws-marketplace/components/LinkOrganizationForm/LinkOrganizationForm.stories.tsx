import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import { LinkOrganizationForm } from "./LinkOrganizationForm";

const NORTHWIND = {
	id: "6f1c2b7e-3a4d-4e8f-9b0a-1c2d3e4f5a6b",
	name: "Northwind Labs",
};

const ORGANIZATIONS = [
	NORTHWIND,
	{ id: "8a9b0c1d-2e3f-4a5b-8c7d-9e0f1a2b3c4d", name: "Acme Robotics" },
	{ id: "0b1c2d3e-4f5a-4b7c-9d9e-0f1a2b3c4d5e", name: "Contoso Platform Team" },
];

const meta = {
	title: "AWS Marketplace/Link organization form",
	component: LinkOrganizationForm,
	args: {
		claimToken: "claim_aws_2f8e91",
		organizations: [NORTHWIND],
	},
	decorators: [
		(Story) => (
			<div className="mx-auto w-full max-w-md p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof LinkOrganizationForm>;

export default meta;
type Story = StoryObj<typeof meta>;

const linkButton = (canvasElement: HTMLElement) =>
	within(canvasElement).getByRole("button", { name: "Link organization" });

export const OneOrganization: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("combobox", { name: "Organization" }),
		).toHaveTextContent("Northwind Labs");
		await expect(linkButton(canvasElement)).toBeEnabled();
	},
};

export const NoneSelected: Story = {
	args: { organizations: ORGANIZATIONS },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("combobox", { name: "Organization" }),
		).toHaveTextContent("Organization");
		await expect(linkButton(canvasElement)).toBeDisabled();
	},
};

export const OrganizationMenuOpen: Story = {
	args: { organizations: ORGANIZATIONS },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("combobox", { name: "Organization" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("listbox")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("option", {
				name: "Contoso Platform Team",
			}),
		).toBeVisible();
	},
};

export const Linking: Story = {
	parameters: webParameters({ trpc: { "awsMarketplace.link": PENDING } }),
	play: async ({ canvasElement }) => {
		await userEvent.click(linkButton(canvasElement));
		await expect(
			await within(canvasElement).findByRole("button", { name: "Linking..." }),
		).toBeDisabled();
	},
};

export const AlreadyPaysByCard: Story = {
	parameters: webParameters({
		trpc: {
			"awsMarketplace.link": {
				ok: false,
				reason: "organization_has_paid_plan",
			},
		},
	}),
	play: async ({ canvasElement }) => {
		await userEvent.click(linkButton(canvasElement));
		await expect(
			await within(canvasElement).findByText(
				"This organization already pays by card. Cancel that plan first, or choose another organization.",
			),
		).toBeVisible();
	},
};

export const MarketplaceUnavailable: Story = {
	parameters: webParameters({
		trpc: { "awsMarketplace.link": trpcError("AWS Marketplace timed out") },
	}),
	play: async ({ canvasElement }) => {
		await userEvent.click(linkButton(canvasElement));
		await expect(
			await within(canvasElement).findByText(
				"AWS Marketplace did not respond. Try again in a few minutes.",
			),
		).toBeVisible();
	},
};
