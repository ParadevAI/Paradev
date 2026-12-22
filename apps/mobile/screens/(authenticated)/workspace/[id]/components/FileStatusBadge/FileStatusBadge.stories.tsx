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

/** A file type change (git `T`): no style of its own, so the grey fallback. */
export const Changed: Story = { args: { status: "changed" } };
