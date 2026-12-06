import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { ConnectionControls } from "./ConnectionControls";

const meta = {
	title: "Integrations/GitHub/Connection controls",
	component: ConnectionControls,
	args: { organizationId: "org_northwind", installations: [] },
	decorators: [
		(Story) => (
			<div className="max-w-xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ConnectionControls>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotInstalled: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Install GitHub App" }),
		).toBeVisible();
	},
};

export const SeveralAccounts: Story = {
	args: {
		installations: [
			{
				id: "inst_northwind",
				accountLogin: "northwind-labs",
				accountType: "Organization",
				suspended: false,
			},
			{
				id: "inst_maya",
				accountLogin: "mayachen",
				accountType: "User",
				suspended: false,
			},
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("northwind-labs")).toBeVisible();
		await expect(canvas.getByText("Personal account")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Add GitHub organization" }),
		).toBeVisible();
	},
};
