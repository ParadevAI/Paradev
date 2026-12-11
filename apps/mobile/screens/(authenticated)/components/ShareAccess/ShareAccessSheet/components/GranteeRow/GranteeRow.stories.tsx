import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { INVITATION, MAYA, MEMBER, PAGE_ROLES, TEAM } from "../../../fixtures";
import { GranteeRow } from "./GranteeRow";

const meta = {
	title: "shared/GranteeRow",
	component: GranteeRow,
	parameters: { fullBleed: true },
	args: {
		grantee: MEMBER,
		roles: PAGE_ROLES,
		isYou: false,
		canManage: true,
		onPress: action("press"),
	},
	render: (args) => (
		<View className="px-4">
			<GranteeRow {...args} />
		</View>
	),
} satisfies Meta<typeof GranteeRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Member: Story = {};

export const You: Story = {
	args: { grantee: { kind: "user", role: "edit", ...MAYA }, isYou: true },
};

export const Team: Story = { args: { grantee: TEAM } };

export const PendingInvite: Story = { args: { grantee: INVITATION } };

/** Someone who cannot manage access sees no menu button. */
export const ReadOnly: Story = { args: { canManage: false } };

export const LongName: Story = {
	args: {
		grantee: {
			kind: "user",
			role: "view",
			userId: "user_long",
			name: "Alexandra Konstantinopoulou-Williamson",
			email: "alexandra@northwind.dev",
			image: null,
		},
	},
};
