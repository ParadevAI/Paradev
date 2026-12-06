import type { Meta, StoryObj } from "@storybook/react-native";
import { UserAvatar } from "./UserAvatar";

const meta = {
	title: "settings/UserAvatar",
	component: UserAvatar,
	args: { name: "Satya Patel", image: null },
} satisfies Meta<typeof UserAvatar>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No photo: the first letters of the first two names. */
export const Initials: Story = {};

export const Photo: Story = {
	args: { name: "Kiet Ho", image: "https://github.com/Kitenite.png" },
};

/** Only the first two names count. */
export const ThreeNames: Story = { args: { name: "Maria José Fernández" } };

/** The profile header size. */
export const Large: Story = {
	args: { className: "size-16", textClassName: "text-xl" },
};
