import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING } from "@/lib/storybook/trpc-react";
import {
	FREE_PLAN,
	ONE_ORGANIZATION,
	TEAM_PLAN,
	TWO_ORGANIZATIONS,
} from "../../../../fixtures";
import { OrganizationMenu } from "./OrganizationMenu";

const meta = {
	title: "Dashboard/Organization menu",
	component: OrganizationMenu,
	decorators: [
		(Story) => (
			<div className="w-56 bg-sidebar p-2">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		trpc: {
			"user.myOrganizations": ONE_ORGANIZATION,
			"billing.activePlan": TEAM_PLAN,
		},
	}),
} satisfies Meta<typeof OrganizationMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

const openMenu = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: /^Organization menu/ }),
	);
	const menu = await within(document.body).findByRole("menu");
	await waitFor(() => expect(menu).toBeVisible());
	return within(menu);
};

export const PaidPlan: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Northwind Labs")).toBeVisible();
		await expect(await canvas.findByText("Team")).toBeVisible();
	},
};

export const FreePlan: Story = {
	parameters: webParameters({ trpc: { "billing.activePlan": FREE_PLAN } }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Northwind Labs")).toBeVisible();
		await expect(canvas.queryByText("Team")).not.toBeInTheDocument();
	},
};

export const OrganizationsLoading: Story = {
	parameters: webParameters({ trpc: { "user.myOrganizations": PENDING } }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Team")).toBeVisible();
		await expect(canvas.queryByText("Maya Chen")).not.toBeInTheDocument();
	},
};

export const Open: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(menu.getByText("maya@northwind.dev")).toBeVisible();
		await expect(menu.getByRole("menuitem", { name: "Log out" })).toBeVisible();
		await expect(
			menu.queryByText("Switch organization"),
		).not.toBeInTheDocument();
	},
};

export const SwitchOrganization: Story = {
	parameters: webParameters({
		trpc: { "user.myOrganizations": TWO_ORGANIZATIONS },
	}),
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Northwind Labs");
		const menu = await openMenu(canvasElement);
		await userEvent.click(
			menu.getByRole("menuitem", { name: "Switch organization" }),
		);
		const option = await within(document.body).findByRole("menuitem", {
			name: "Birchwood Health",
		});
		await waitFor(() => expect(option).toBeVisible());
		await expect(
			within(document.body).getByRole("menuitem", { name: "Northwind Labs" }),
		).toBeVisible();
	},
};
