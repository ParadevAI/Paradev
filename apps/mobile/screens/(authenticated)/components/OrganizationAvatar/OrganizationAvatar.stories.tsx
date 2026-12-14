import type { Meta, StoryObj } from "@storybook/react-native";
import { LOGO_IMAGE } from "@/.rnstorybook/fixtures/images";
import { OrganizationAvatar } from "./OrganizationAvatar";

const meta = {
	title: "shared/OrganizationAvatar",
	component: OrganizationAvatar,
	args: { name: "Paradev", logo: null, size: 36 },
} satisfies Meta<typeof OrganizationAvatar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Initial: Story = {};

/** The header button's size. */
export const Small: Story = { args: { name: "Acme Robotics", size: 26 } };

export const Large: Story = { args: { name: "Northwind Labs", size: 64 } };

/** No name falls back to "O". */
export const NoName: Story = { args: { name: null } };

export const WithLogo: Story = {
	args: { name: "GitHub", logo: LOGO_IMAGE },
};
