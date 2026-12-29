import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ScrollButton } from "./ScrollButton";

const meta = {
	title: "workspace/ScrollButton",
	component: ScrollButton,
	args: { icon: "arrowDown", onPress: action("scroll to bottom") },
} satisfies Meta<typeof ScrollButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Terminal: Story = {};

export const Chat: Story = { args: { icon: "chevronDown" } };
