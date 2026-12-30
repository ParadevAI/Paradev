import type { Meta, StoryObj } from "@storybook/react-native";
import { FailedLabel } from "./FailedLabel";

const meta = {
	title: "workspace/FailedLabel",
	component: FailedLabel,
	args: {},
} satisfies Meta<typeof FailedLabel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
