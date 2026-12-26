import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { InstallationRow } from "./InstallationRow";

const meta = {
	title: "Integrations/GitHub/Installation row",
	component: InstallationRow,
	args: {
		organizationId: "org_northwind",
		installation: {
			id: "inst_northwind",
			accountLogin: "northwind-labs",
			accountType: "Organization",
			suspended: false,
		},
	},
	decorators: [
		(Story) => (
			<div className="max-w-xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof InstallationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Organization: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("northwind-labs")).toBeVisible();
		await expect(canvas.getByText("Organization")).toBeVisible();
	},
};

export const PersonalAccount: Story = {
	args: {
		installation: {
			id: "inst_maya",
			accountLogin: "mayachen",
			accountType: "User",
			suspended: false,
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Personal account"),
		).toBeVisible();
	},
};

export const Suspended: Story = {
	args: {
		installation: {
			id: "inst_northwind",
			accountLogin: "northwind-labs",
			accountType: "Organization",
			suspended: true,
		},
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Suspended")).toBeVisible();
	},
};

export const SuspendedNarrow: Story = {
	args: {
		installation: {
			id: "inst_northwind",
			accountLogin: "northwind-labs",
			accountType: "Organization",
			suspended: true,
		},
	},
	globals: { viewport: { value: "mobile1", isRotated: false } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByText("northwind-labs").closest(".border");
		const button = canvas.getByRole("button", { name: "Disconnect" });
		await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
			row?.getBoundingClientRect().right ?? 0,
		);
	},
};

export const DisconnectDialog: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Disconnect" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("alertdialog")).toBeVisible(),
		);
		await expect(
			within(document.body).getByText("Disconnect northwind-labs?"),
		).toBeVisible();
	},
};

export const Disconnecting: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
		const dialog = within(document.body);
		await waitFor(() => expect(dialog.getByRole("alertdialog")).toBeVisible());
		await userEvent.click(
			within(dialog.getByRole("alertdialog")).getByRole("button", {
				name: "Disconnect",
			}),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Disconnecting..." }),
			).toBeDisabled(),
		);
	},
};
