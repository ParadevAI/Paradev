import type { Meta, StoryObj } from "@storybook/react-native";
import { SECOND_PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import { UserAvatar } from "./UserAvatar";

const meta = {
	title: "settings/UserAvatar",
	component: UserAvatar,
	args: { name: "Satya Patel", image: null },
} satisfies Meta<typeof UserAvatar>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No photo: the first letters of the first and last names. */
export const Initials: Story = {};

export const Photo: Story = {
	args: { name: "Kiet Ho", image: SECOND_PERSON_PHOTO },
};

/** Only the first and last names count. */
export const ThreeNames: Story = { args: { name: "Maria José Fernández" } };

/** Extra spaces around and between the names. */
export const ExtraSpaces: Story = { args: { name: "  Satya   Patel " } };

/** No name yet. */
export const EmptyName: Story = { args: { name: "" } };

/** The profile header size. */
export const Large: Story = {
	args: { className: "size-20", textClassName: "text-xl" },
};
