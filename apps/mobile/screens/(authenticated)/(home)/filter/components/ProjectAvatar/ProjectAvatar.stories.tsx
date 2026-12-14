import type { Meta, StoryObj } from "@storybook/react-native";
import { LOGO_IMAGE } from "@/.rnstorybook/fixtures/images";
import { ProjectAvatar } from "./ProjectAvatar";

const meta = {
	title: "home/ProjectAvatar",
	component: ProjectAvatar,
	args: { name: "superset", iconUrl: null, size: 20 },
} satisfies Meta<typeof ProjectAvatar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Initial: Story = {};

export const Large: Story = { args: { name: "web-dashboard", size: 48 } };

/** No name yet: the avatar falls back to "P". */
export const NoName: Story = { args: { name: null, size: 48 } };

export const WithIcon: Story = {
	args: { iconUrl: LOGO_IMAGE, size: 48 },
};

/** The icon cannot load: the initial stays. */
export const BrokenIcon: Story = {
	args: { iconUrl: "https://invalid.example/icon.png", size: 48 },
};
