import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ChatNotice } from "./ChatNotice";

const meta = {
	title: "workspace/ChatNotice",
	component: ChatNotice,
	parameters: { fullBleed: true },
	args: {
		action: "Couldn't load earlier messages. Retry",
		retrying: false,
		onRetry: action("retry"),
	},
} satisfies Meta<typeof ChatNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const Retrying: Story = { args: { retrying: true } };

export const WithMessage: Story = {
	args: { message: "Couldn't reach workspace", action: "Try again" },
};
