import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	DIRECTORY,
	generalAccess,
	INES,
	MANY_GRANTEES,
	never,
	ONE_GRANTEE,
	ORGANIZATION,
	ORGANIZATION_LOGO,
	PRIYA,
	ROLES,
	userGrantee,
	withSharePopover,
} from "./fixtures";
import { ShareAccess } from "./ShareAccess";

const handlers = {
	onChange: fn(async () => {}),
	onRoleChange: fn(async () => {}),
};

const meta = {
	title: "Share access/Panel",
	component: ShareAccess,
	decorators: [withSharePopover],
	args: {
		title: "Share page",
		owner: PRIYA,
		currentUserId: PRIYA.userId,
		grantees: ONE_GRANTEE,
		canManage: true,
		roles: ROLES,
		defaultRole: "comment",
		roleNote: "",
		directory: DIRECTORY,
		organizationName: ORGANIZATION,
		inviteNew: "allowed",
		onUpgrade: fn(),
		general: generalAccess("just_me", handlers),
		onAdd: fn(async () => {}),
		onRemove: fn(async () => {}),
		onSetRole: fn(async () => {}),
		onResendInvite: fn(async () => {}),
		onCopyLink: fn(async () => {}),
	},
} satisfies Meta<typeof ShareAccess>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody but the owner, and only people invited can open it. */
export const OnlyInvited: Story = { args: { grantees: [] } };

/** One person added; the whole organization can comment. */
export const Organization: Story = {
	args: {
		general: generalAccess("org", handlers),
		organizationLogo: ORGANIZATION_LOGO,
	},
};

/** Public link, and enough people, teams and pending invites that the list scrolls. */
export const PublicManyPeople: Story = {
	args: {
		grantees: MANY_GRANTEES,
		general: generalAccess("everyone", handlers, { role: "view" }),
	},
};

/** Someone the page is shared with: no invite field, no menus, nothing to change. */
export const Viewer: Story = {
	args: {
		currentUserId: INES.userId,
		canManage: false,
		grantees: MANY_GRANTEES,
		general: generalAccess("org", handlers),
	},
};

export const OwnerAccountDeleted: Story = {
	args: { owner: null, currentUserId: INES.userId },
};

/** A workspace has one role, so rows and the invite view name no choice. */
export const SingleRole: Story = {
	args: {
		title: "Share workspace",
		roles: ROLES.slice(0, 1),
		defaultRole: "view",
		roleNote: "Can view",
		grantees: [userGrantee(INES, null)],
		general: {
			...generalAccess("org", handlers),
			role: undefined,
		},
	},
};

export const LinkCopied: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Copy link" }));
		await expect(
			await canvas.findByRole("button", { name: "Copied" }),
		).toBeVisible();
		await expect(args.onCopyLink).toHaveBeenCalledOnce();
	},
};

/** Typing on the field opens the invite view with what was typed. */
export const InviteFromTyping: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		canvas
			.getByRole("button", { name: "Add people or teams by name or email" })
			.focus();
		await userEvent.keyboard("m");
		await expect(
			await canvas.findByRole("combobox", { name: "Add people" }),
		).toHaveValue("m");
	},
};

/** A general access change that has not answered yet: both pickers wait. */
export const ChangePending: Story = {
	args: {
		general: generalAccess(
			"org",
			{ onChange: never, onRoleChange: never },
			{ role: "view" },
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("combobox", { name: "What general access allows" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("option", { name: /Can edit/ }),
		);
		await expect(
			await canvas.findByRole("combobox", { name: "Who can open it" }),
		).toBeDisabled();
	},
};
