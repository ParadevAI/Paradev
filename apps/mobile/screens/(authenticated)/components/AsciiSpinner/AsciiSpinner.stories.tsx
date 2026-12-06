import type { Meta, StoryObj } from "@storybook/react-native";
import { AsciiSpinner } from "./AsciiSpinner";

const meta = {
	title: "shared/AsciiSpinner",
	component: AsciiSpinner,
} satisfies Meta<typeof AsciiSpinner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
