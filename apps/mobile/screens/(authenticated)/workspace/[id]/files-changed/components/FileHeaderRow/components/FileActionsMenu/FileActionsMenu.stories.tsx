import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { FileActionsMenu } from "./FileActionsMenu";

const meta = {
	title: "workspace/FileActionsMenu",
	component: FileActionsMenu,
	args: {
		onCopyPath: action("copy path"),
		onViewFile: action("view file"),
		onAddComment: action("add comment"),
		onDelete: action("delete"),
	},
} satisfies Meta<typeof FileActionsMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Closed; a tap opens the native menu. */
export const Default: Story = {};

/** One turn's changes: the file cannot be deleted from there. */
export const TurnChanges: Story = { args: { onDelete: undefined } };
