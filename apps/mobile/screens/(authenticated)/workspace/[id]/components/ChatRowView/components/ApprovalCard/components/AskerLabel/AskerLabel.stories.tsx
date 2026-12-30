import type { Meta, StoryObj } from "@storybook/react-native";
import { AskerLabel } from "./AskerLabel";

const meta = {
	title: "workspace/AskerLabel",
	component: AskerLabel,
	args: { name: "Review the migration" },
} satisfies Meta<typeof AskerLabel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongName: Story = {
	args: {
		name: "Check every caller of the workspace status procedure for a released build",
	},
};
