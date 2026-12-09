import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	DESIGN,
	INES,
	inviteGrantee,
	LONG_NAME,
	PLATFORM,
	PRIYA,
	ROLES,
	teamGrantee,
	userGrantee,
	withSharePopover,
} from "../../fixtures";
import { GranteeRow } from "./GranteeRow";

const meta = {
	title: "Share access/Grantee row",
	component: GranteeRow,
	decorators: [
		(Story) => (
			<div className="px-3 py-2.5">
				<Story />
			</div>
		),
		withSharePopover,
	],
	args: {
		grantee: userGrantee(INES, "comment"),
		roles: ROLES,
		canManage: true,
		isYou: false,
		effective: null,
		highlighted: false,
		onSetRole: fn(),
		onRemove: fn(),
		onResendInvite: undefined,
	},
} satisfies Meta<typeof GranteeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const openMenu = async (canvasElement: HTMLElement) => {
	await userEvent.click(within(canvasElement).getByRole("button"));
	return within(await within(document.body).findByRole("menu"));
};

export const Person: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button"),
		).toHaveAccessibleName("Access for Ines Duarte Can comment");
	},
};

export const PersonWithPhoto: Story = {
	args: { grantee: userGrantee(PRIYA, "edit") },
};

/** The viewer's own row, as someone who cannot manage sharing: plain text, no menu. */
export const YouReadOnly: Story = { args: { isYou: true, canManage: false } };

export const Team: Story = { args: { grantee: teamGrantee(DESIGN, "view") } };

export const TeamOfOne: Story = {
	args: { grantee: teamGrantee(PLATFORM, "view") },
};

export const PendingInvite: Story = {
	args: {
		grantee: inviteGrantee("dana.whitfield@contractor-studio.example"),
		onResendInvite: fn(),
	},
};

export const LongName: Story = {
	args: { grantee: userGrantee(LONG_NAME, "comment") },
};

/** A row that was just added stands out for a moment. */
export const JustAdded: Story = { args: { highlighted: true } };

export const RoleMenu: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await waitFor(() =>
			expect(menu.getByRole("menuitem", { name: /Can edit/ })).toBeVisible(),
		);
	},
};

/** A team gives this person more than their own share does, and the menu says so. */
export const StrongerAccessFromTeam: Story = {
	args: {
		grantee: userGrantee(INES, "view"),
		effective: { role: "comment", via: "Design" },
	},
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await waitFor(() => expect(menu.getByText("via Design")).toBeVisible());
		await expect(menu.getByText("Current access")).toBeVisible();
	},
};

export const InviteMenu: Story = {
	args: { grantee: inviteGrantee("lee@globex.com"), onResendInvite: fn() },
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await waitFor(() =>
			expect(
				menu.getByRole("menuitem", { name: "Resend invite" }),
			).toBeVisible(),
		);
		await expect(
			menu.getByRole("menuitem", { name: "Cancel invite" }),
		).toBeVisible();
	},
};
