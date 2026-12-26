import type { Meta, StoryObj } from "@storybook/react-native";
import { PlaceEmptyNote } from "./PlaceEmptyNote";

const meta = {
	title: "home/PlaceEmptyNote",
	component: PlaceEmptyNote,
	parameters: { fullBleed: true },
	args: { label: "No workspaces on this host yet" },
} satisfies Meta<typeof PlaceEmptyNote>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Loading: Story = { args: { label: null } };

export const HostFailed: Story = {
	args: { label: "Could not reach the workspace host" },
};
