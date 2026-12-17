import type { Meta, StoryObj } from "@storybook/react-vite";
import { FaGithub } from "react-icons/fa";
import { SiLinear } from "react-icons/si";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { IntegrationRow } from "./IntegrationRow";

const meta = {
	component: IntegrationRow,
	args: {
		name: "Linear",
		description: "Sync issues and projects between Linear and Paradev tasks.",
		icon: <SiLinear className="size-5" />,
		isConnected: true,
		connectedOrgName: "Acme",
		onManage: fn(),
	},
	decorators: [
		(Story) => (
			<div className="w-full max-w-4xl">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof IntegrationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

function rowOf(button: HTMLElement): HTMLElement {
	const row = button.closest<HTMLElement>(".justify-between");
	if (!row) throw new Error("Expected the integration row");
	return row;
}

export const Connected: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvasElement).toHaveTextContent("Connected to Acme");
		await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
		await expect(args.onManage).toHaveBeenCalledOnce();
	},
};

export const ConnectedWithoutOrganizationName: Story = {
	args: { connectedOrgName: null },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Connected")).toBeVisible();
	},
};

export const NotConnected: Story = {
	args: { isConnected: false, connectedOrgName: null },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Not connected")).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Connect" })).toBeVisible();
	},
};

export const Loading: Story = {
	args: { isLoading: true },
	play: async ({ canvasElement }) => {
		await expect(canvasElement).not.toHaveTextContent("Connected to Acme");
	},
};

export const ProPlanRequired: Story = {
	args: { isConnected: false, connectedOrgName: null, showProBadge: true },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("PRO")).toBeVisible();
	},
};

export const ManyGithubInstallations: Story = {
	args: {
		name: "GitHub",
		description: "Link pull requests and let cloud workspaces push branches.",
		icon: <FaGithub className="size-5" />,
		connectedOrgName:
			"acme-platform-infrastructure, acme-labs-experimental, acme-design-systems, acme-customer-success-tooling",
	},
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button", {
			name: "Manage",
		});
		const row = rowOf(button);
		const description = within(row).getByText(/Link pull requests/);
		await expect(description.clientWidth).toBeGreaterThanOrEqual(160);
		expectSoundLayout(row);
	},
};

export const Narrow: Story = {
	args: {
		name: "GitHub",
		description: "Link pull requests and let cloud workspaces push branches.",
		icon: <FaGithub className="size-5" />,
		connectedOrgName: "acme-platform-infrastructure",
	},
	decorators: [
		(Story) => (
			<div className="w-[480px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button", {
			name: "Manage",
		});
		const row = rowOf(button);
		await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
			row.getBoundingClientRect().right,
		);
		await expect(within(row).getByText("GitHub")).toBeVisible();
		expectSoundLayout(row);
	},
};
