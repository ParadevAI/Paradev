import type { Meta, StoryObj } from "@storybook/react-native";
import { SelectionTick } from "./SelectionTick";

const meta = {
	title: "shared/SelectionTick",
	component: SelectionTick,
	args: { selected: false },
} satisfies Meta<typeof SelectionTick>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Selected: Story = { args: { selected: true } };
