import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	DIRECTORY,
	INES,
	inviteGrantee,
	never,
	ORGANIZATION,
	PLATFORM,
	PRIYA,
	ROLES,
	teamGrantee,
	userGrantee,
	withSharePopover,
} from "../../fixtures";
import { InviteView } from "./InviteView";

const meta = {
	title: "Share access/Invite view",
	component: InviteView,
	decorators: [withSharePopover],
	args: {
		directory: DIRECTORY,
		grantees: [
			userGrantee(INES, "edit"),
			teamGrantee(PLATFORM),
			inviteGrantee("lee@globex.com"),
		],
		ownerId: PRIYA.userId,
		organizationName: ORGANIZATION,
		inviteNew: "allowed",
		roles: ROLES,
		defaultRole: "comment",
		roleNote: "",
		initialQuery: "",
		onAdd: fn(async () => {}),
		onUpgrade: fn(),
		onBack: fn(),
		onDone: fn(),
	},
} satisfies Meta<typeof InviteView>;

export default meta;
type Story = StoryObj<typeof meta>;

const field = (canvasElement: HTMLElement) =>
	within(canvasElement).getByRole("combobox", { name: "Add people" });

/** Nothing typed: everyone is a suggestion, and people who already have access sink and dim. */
export const Browsing: Story = {};

/** The highlighted result is the combobox's active descendant, so a screen reader reads it. */
export const Searching: Story = {
	args: { initialQuery: "ma" },
	play: async ({ canvasElement }) => {
		const id = field(canvasElement).getAttribute("aria-activedescendant");
		await expect(id).toBeTruthy();
		const option = document.getElementById(id ?? "");
		await expect(option).toHaveAttribute("role", "option");
		await expect(option).toHaveClass("bg-accent");
	},
};

export const NoMatch: Story = { args: { initialQuery: "quentin" } };

/** An address without its domain offers completions; Tab fills the highlighted one. */
export const EmailCompletion: Story = { args: { initialQuery: "ana@" } };

export const NewAddress: Story = { args: { initialQuery: "ana@globex.com" } };

export const AlreadyInvited: Story = {
	args: { initialQuery: "lee@globex.com" },
};

export const InvalidAddress: Story = {
	args: { initialQuery: "sam@studio" },
	play: async ({ canvasElement }) => {
		field(canvasElement).focus();
		await userEvent.keyboard("{Enter}");
		await expect(
			await within(canvasElement).findByText("Enter a full email address"),
		).toBeVisible();
	},
};

/** A member who is not an admin cannot invite someone new. */
export const AdminsOnly: Story = {
	args: { inviteNew: "admins-only", initialQuery: "ana@" },
};

/** A person, a team and a new address picked: the button invites and the footer says what new people get. */
export const Staged: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("option", { name: /Maya Chen/ }),
		);
		await userEvent.click(canvas.getByRole("option", { name: /Design/ }));
		await userEvent.type(field(canvasElement), "ana@globex.com{Enter}");
		await expect(
			await canvas.findByRole("button", { name: "Invite" }),
		).toBeEnabled();
		await expect(
			canvas.getByRole("button", { name: "Remove ana@globex.com" }),
		).toBeVisible();
	},
};

/** The request is on its way: the button waits and the view stays open. */
export const Submitting: Story = {
	args: { onAdd: fn(never) },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("option", { name: /Sam Reyes/ }),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Share" }));
		await expect(
			await canvas.findByRole("button", { name: "Share" }),
		).toBeDisabled();
		await expect(args.onAdd).toHaveBeenCalledWith({
			grantees: [{ kind: "user", userId: "user-sam" }],
			emails: [],
			role: "comment",
		});
		await expect(args.onDone).not.toHaveBeenCalled();
	},
};

/** One role: a note in place of the role picker. */
export const SingleRole: Story = {
	args: { roles: ROLES.slice(0, 1), defaultRole: "view", roleNote: "Can view" },
};
