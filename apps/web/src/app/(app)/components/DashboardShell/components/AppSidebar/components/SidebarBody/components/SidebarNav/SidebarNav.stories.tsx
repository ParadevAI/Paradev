import type { Meta, StoryObj } from "@storybook/react-vite";
import { messages as frenchMessages } from "@superset/i18n/messages/fr";
import { I18nProvider } from "@superset/i18n/react";
import { expect, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { withCloudUsageFlag } from "../../../../fixtures";
import { SidebarNav } from "./SidebarNav";

const meta = {
	title: "Dashboard/Sidebar nav",
	component: SidebarNav,
	decorators: [
		withCloudUsageFlag(true),
		(Story) => (
			<div className="w-56 bg-sidebar py-4">
				<Story />
			</div>
		),
	],
	parameters: webParameters({ pathname: "/" }),
} satisfies Meta<typeof SidebarNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HomeActive: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("link", { name: "Home" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		await expect(
			await canvas.findByRole("link", { name: "Cloud usage" }),
		).toBeVisible();
	},
};

export const NestedRouteActive: Story = {
	parameters: webParameters({
		pathname: "/settings/cloud-usage/workspaces",
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("link", { name: "Cloud usage" }),
		).toHaveAttribute("aria-current", "page");
	},
};

export const CloudUsageFlagOff: Story = {
	decorators: [withCloudUsageFlag(false)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("link", { name: "Billing" })).toBeVisible();
		await expect(
			canvas.queryByRole("link", { name: "Cloud usage" }),
		).not.toBeInTheDocument();
	},
};

export const French: Story = {
	decorators: [
		(Story) => (
			<I18nProvider locale="fr" initialMessages={frenchMessages}>
				<Story />
			</I18nProvider>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("link", { name: "Intégrations" }),
		).toBeVisible();
		await expect(
			canvas.queryByRole("link", { name: "Integrations" }),
		).not.toBeInTheDocument();
	},
};
