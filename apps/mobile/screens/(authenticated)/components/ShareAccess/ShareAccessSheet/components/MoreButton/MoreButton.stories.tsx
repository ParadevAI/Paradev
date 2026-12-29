import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { MoreButton } from "./MoreButton";

const meta = {
	title: "shared/MoreButton",
	component: MoreButton,
	args: { a11yLabel: "Change access for Diego", onPress: action("open") },
} satisfies Meta<typeof MoreButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
