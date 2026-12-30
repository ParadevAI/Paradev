import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ShareLoadNotice } from "./ShareLoadNotice";

const meta = {
	title: "shared/ShareLoadNotice",
	component: ShareLoadNotice,
	args: {
		load: { state: "pending", retry: action("retry") },
		failedMessage: "Could not check who has access",
	},
} satisfies Meta<typeof ShareLoadNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Pending: Story = {};

export const Failed: Story = {
	args: { load: { state: "failed", retry: action("retry") } },
};
