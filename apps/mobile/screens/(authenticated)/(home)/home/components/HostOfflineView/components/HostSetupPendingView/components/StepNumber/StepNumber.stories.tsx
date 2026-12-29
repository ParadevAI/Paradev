import type { Meta, StoryObj } from "@storybook/react-native";
import { StepNumber } from "./StepNumber";

const meta = {
	title: "home/StepNumber",
	component: StepNumber,
	args: { step: 1 },
} satisfies Meta<typeof StepNumber>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
