import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	confirmPublic,
	generalAccess,
	never,
	ORGANIZATION,
	ORGANIZATION_LOGO,
	withSharePopover,
} from "../../fixtures";
import { GeneralAccess } from "./GeneralAccess";

const handlers = {
	onChange: fn(async () => {}),
	onRoleChange: fn(async () => {}),
};

const meta = {
	title: "Share access/General access",
	component: GeneralAccess,
	decorators: [
		(Story) => (
			<div className="px-3 py-2.5">
				<Story />
			</div>
		),
		withSharePopover,
	],
	args: {
		general: generalAccess("just_me", handlers),
		canManage: true,
		organizationName: ORGANIZATION,
		organizationLogo: null,
	},
} satisfies Meta<typeof GeneralAccess>;

export default meta;
type Story = StoryObj<typeof meta>;

const who = (canvasElement: HTMLElement) =>
	within(canvasElement).getByRole("combobox", { name: "Who can open it" });

/** Only people invited: no role, because general access gives nobody anything. */
export const OnlyInvited: Story = {};

/** The organization's initial stands in for a logo it has not set. */
export const Organization: Story = {
	args: { general: generalAccess("org", handlers) },
};

export const OrganizationWithLogo: Story = {
	args: {
		general: generalAccess("org", handlers, { role: "edit" }),
		organizationLogo: ORGANIZATION_LOGO,
	},
};

export const Public: Story = {
	args: { general: generalAccess("everyone", handlers, { role: "view" }) },
};

export const ReadOnly: Story = {
	args: { canManage: false, general: generalAccess("org", handlers) },
};

export const Options: Story = {
	args: { general: generalAccess("org", handlers) },
	play: async ({ canvasElement }) => {
		await userEvent.click(who(canvasElement));
		const option = await within(document.body).findByRole("option", {
			name: /Anyone with the link/,
		});
		await waitFor(() => expect(option).toBeVisible());
	},
};

export const RoleOptions: Story = {
	args: { general: generalAccess("everyone", handlers) },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("combobox", {
				name: "What general access allows",
			}),
		);
		const description = await within(document.body).findByText(
			"Publish new versions, rename and share",
		);
		await waitFor(() => expect(description).toBeVisible());
	},
};

/** Widening to the public asks first. */
export const ConfirmPublic: Story = {
	args: {
		general: generalAccess("org", handlers, { confirm: confirmPublic }),
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(who(canvasElement));
		await userEvent.click(
			await within(document.body).findByRole("option", {
				name: /Anyone with the link/,
			}),
		);
		const dialog = await within(document.body).findByRole("alertdialog", {
			name: "Make this page public?",
		});
		await waitFor(() => expect(dialog).toBeVisible());
	},
};

/** The change has not answered yet: both pickers are disabled. */
export const Saving: Story = {
	args: {
		general: generalAccess("org", {
			onChange: fn(never),
			onRoleChange: fn(never),
		}),
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(who(canvasElement));
		await userEvent.click(
			await within(document.body).findByRole("option", {
				name: /Only people invited/,
			}),
		);
		await expect(
			await within(canvasElement).findByRole("combobox", {
				name: "Who can open it",
			}),
		).toBeDisabled();
	},
};
