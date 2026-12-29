import type { Meta, StoryObj } from "@storybook/react-native";
import { Heading } from "./Heading";

const meta = {
	title: "workspace/Heading",
	component: Heading,
	args: { title: "Workspace files are gone", name: "Fix relay reconnect" },
} satisfies Meta<typeof Heading>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Untitled: Story = { args: { name: "" } };

export const LongName: Story = {
	args: {
		name: "Move every cloud workspace status write into one transaction",
	},
};
