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

/** A stopped chat: what the host reported, Resume and a new chat. */
export const StoppedWithDetail: Story = {
	args: {
		message: "This chat was stopped.",
		detail: "claude exited with code 137",
		action: "Resume",
		secondaryAction: "Start a new chat",
		onSecondary: action("start a new chat"),
	},
};

/** The message stays while the retry runs. */
export const RetryingWithMessage: Story = {
	args: { ...WithMessage.args, retrying: true },
};
