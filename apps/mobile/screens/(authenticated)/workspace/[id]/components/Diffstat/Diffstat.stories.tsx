import type { Meta, StoryObj } from "@storybook/react-native";
import { Diffstat } from "./Diffstat";

const meta = {
	title: "workspace/Diffstat",
	component: Diffstat,
	args: { additions: 42, deletions: 7 },
} satisfies Meta<typeof Diffstat>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LargeChange: Story = {
	args: { additions: 12_480, deletions: 9_316 },
};

/** The size the pull request dock chip uses. */
export const DockChipSize: Story = { args: { className: "text-[15px]" } };
