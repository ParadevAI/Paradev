import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import {
	INVITATION,
	MEMBER,
	PAGE_ROLES,
	WORKSPACE_ROLES,
} from "../../../fixtures";
import { GranteeAccessList } from "./GranteeAccessList";

const meta = {
	title: "shared/GranteeAccessList",
	component: GranteeAccessList,
	parameters: { ownsScroll: true },
	args: {
		grantee: MEMBER,
		roles: PAGE_ROLES,
		onSetRole: action("set role"),
		onRemove: action("remove"),
	},
} satisfies Meta<typeof GranteeAccessList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Person: Story = {};

export const PendingInvite: Story = { args: { grantee: INVITATION } };

/** A workspace has one role, so access can only be removed. */
export const OneRole: Story = {
	args: { roles: WORKSPACE_ROLES, onSetRole: undefined },
};
