import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { OrganizationDropdownTrigger } from "./OrganizationDropdownTrigger";

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2563eb"/></svg>',
)}`;

const meta = {
	component: OrganizationDropdownTrigger,
	args: {
		variant: "topbar",
		displayName: "Northwind Labs",
		organizationName: "Northwind Labs",
		organizationLogo: PHOTO,
		userName: "Kiet Ho",
		userImage: PHOTO,
		planLabel: "Team",
	},
} satisfies Meta<typeof OrganizationDropdownTrigger>;

export default meta;
type Story = StoryObj<typeof meta>;

function hasName(name: string): Story["play"] {
	return async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button");
		await waitFor(() => expect(button.querySelector("img")).not.toBeNull());
		await expect(button).toHaveAccessibleName(name);
	};
}

export const Topbar: Story = {
	play: hasName("Organization menu Northwind Labs Team"),
};

export const Expanded: Story = {
	args: { variant: "expanded" },
	play: hasName("Organization menu Northwind Labs Team"),
};

export const Collapsed: Story = {
	args: { variant: "collapsed" },
	play: hasName("Organization menu Northwind Labs"),
};

export const Rail: Story = {
	args: { variant: "rail" },
	play: hasName("Organization menu Kiet Ho"),
};
