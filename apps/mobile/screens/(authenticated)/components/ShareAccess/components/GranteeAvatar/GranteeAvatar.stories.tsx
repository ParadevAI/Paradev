import type { Meta, StoryObj } from "@storybook/react-native";
import { UserPlus, Users } from "lucide-react-native";
import { PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import { GranteeAvatar } from "./GranteeAvatar";

const meta = {
	title: "shared/GranteeAvatar",
	component: GranteeAvatar,
} satisfies Meta<typeof GranteeAvatar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Initials: Story = {
	args: { kind: "person", name: "Maya Chen", image: null },
};

export const SingleName: Story = {
	args: { kind: "person", name: "Priya", image: null },
};

export const Photo: Story = {
	args: {
		kind: "person",
		name: "The Octocat",
		image: PERSON_PHOTO,
	},
};

export const Team: Story = { args: { kind: "icon", icon: Users } };

export const Invitation: Story = {
	args: { kind: "icon", icon: UserPlus, dashed: true },
};
