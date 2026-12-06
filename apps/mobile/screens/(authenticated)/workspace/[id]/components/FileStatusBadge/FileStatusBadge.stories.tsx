import type { Meta, StoryObj } from "@storybook/react-native";
import { FileStatusBadge } from "./FileStatusBadge";

const meta = {
	title: "workspace/FileStatusBadge",
	component: FileStatusBadge,
	args: { status: "added" },
} satisfies Meta<typeof FileStatusBadge>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Untracked files look the same. */
export const Added: Story = {};

export const Modified: Story = { args: { status: "modified" } };

export const Deleted: Story = { args: { status: "deleted" } };

export const Renamed: Story = { args: { status: "renamed" } };

export const Copied: Story = { args: { status: "copied" } };

/** A status the app does not know. */
export const Unknown: Story = { args: { status: "unmerged" } };
