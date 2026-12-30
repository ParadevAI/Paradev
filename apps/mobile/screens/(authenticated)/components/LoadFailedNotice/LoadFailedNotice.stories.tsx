import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { LoadFailedNotice } from "./LoadFailedNotice";

const meta = {
	title: "shared/LoadFailedNotice",
	component: LoadFailedNotice,
	parameters: { fullBleed: true },
	args: {
		message: "Could not load workspaces",
		onRetry: action("retry"),
	},
} satisfies Meta<typeof LoadFailedNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Workspaces: Story = {};

export const Members: Story = { args: { message: "Could not load members." } };

export const Branches: Story = { args: { message: "Could not load branches" } };

export const Projects: Story = { args: { message: "Could not load projects" } };

export const Machines: Story = {
	args: { message: "Could not load your machines" },
};

export const Chats: Story = { args: { message: "Could not load chats" } };
