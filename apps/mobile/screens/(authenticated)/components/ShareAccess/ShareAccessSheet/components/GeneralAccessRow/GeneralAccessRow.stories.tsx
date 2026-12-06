import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { generalAccess, PAGE_ROLES, WORKSPACE_ROLES } from "../../../fixtures";
import { GeneralAccessRow } from "./GeneralAccessRow";

const meta = {
	title: "shared/GeneralAccessRow",
	component: GeneralAccessRow,
	parameters: { fullBleed: true },
	args: {
		general: generalAccess("just_me"),
		roles: PAGE_ROLES,
		canManage: true,
		onOpenWho: action("open who"),
		onOpenLevel: action("open level"),
	},
	render: (args) => (
		<View className="px-4">
			<GeneralAccessRow {...args} />
		</View>
	),
} satisfies Meta<typeof GeneralAccessRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OnlyPeopleInvited: Story = {};

/** A workspace has one role, so it shows as plain text. */
export const Organization: Story = {
	args: { general: generalAccess("org"), roles: WORKSPACE_ROLES },
};

/** A page has several roles, so the role is a choice too. */
export const AnyoneWithLink: Story = {
	args: { general: generalAccess("everyone", "comment") },
};

export const ReadOnly: Story = {
	args: { general: generalAccess("everyone", "view"), canManage: false },
};
