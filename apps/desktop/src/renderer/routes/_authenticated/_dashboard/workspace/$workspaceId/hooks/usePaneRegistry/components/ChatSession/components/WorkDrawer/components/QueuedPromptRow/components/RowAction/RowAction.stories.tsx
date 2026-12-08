import type { Meta, StoryObj } from "@storybook/react-vite";
import { Pencil, Trash2 } from "lucide-react";
import { fn } from "storybook/test";
import { RowAction } from "./RowAction";

const meta = {
	component: RowAction,
	args: {
		icon: Pencil,
		label: "Edit",
		tooltip: "Edit",
		tabbable: true,
		onClick: fn(),
	},
} satisfies Meta<typeof RowAction>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Edit: Story = {};

export const Remove: Story = {
	args: {
		icon: Trash2,
		label: "Remove queued message",
		tooltip: "Remove",
	},
};
