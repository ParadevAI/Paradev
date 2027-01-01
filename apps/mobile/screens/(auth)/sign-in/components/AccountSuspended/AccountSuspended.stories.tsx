import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { AccountSuspended } from "./AccountSuspended";

const meta = {
	title: "auth/AccountSuspended",
	component: AccountSuspended,
	parameters: { ownsScroll: true },
	args: { onSwitch: action("switch account") },
} satisfies Meta<typeof AccountSuspended>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
