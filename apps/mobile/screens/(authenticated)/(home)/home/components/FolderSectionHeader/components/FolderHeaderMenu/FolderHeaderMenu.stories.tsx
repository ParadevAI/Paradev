import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { FolderHeaderMenu } from "./FolderHeaderMenu";

const meta = {
	title: "home/FolderHeaderMenu",
	component: FolderHeaderMenu,
	args: {
		color: "#3b82f6",
		onRename: action("rename"),
		onSetColor: action("set color"),
		onDelete: action("delete"),
	},
} satisfies Meta<typeof FolderHeaderMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Colored: Story = {};

export const NoColor: Story = { args: { color: null } };
