import type { Meta, StoryObj } from "@storybook/react-native";
import { SectionLabel } from "./SectionLabel";

const meta = {
	title: "home/SectionLabel",
	component: SectionLabel,
	parameters: { fullBleed: true },
	args: { label: "Pinned" },
} satisfies Meta<typeof SectionLabel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongLabel: Story = {
	args: { label: "No cloud workspaces match these filters on this account" },
};
