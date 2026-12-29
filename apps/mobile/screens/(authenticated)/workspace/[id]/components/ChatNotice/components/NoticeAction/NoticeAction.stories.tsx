import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { NoticeAction } from "./NoticeAction";

const meta = {
	title: "workspace/NoticeAction",
	component: NoticeAction,
	args: { label: "Try again", onPress: action("press") },
} satisfies Meta<typeof NoticeAction>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongLabel: Story = {
	args: { label: "Couldn't load earlier messages. Retry" },
};
