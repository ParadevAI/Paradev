import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { RefreshFailedNotice } from "./RefreshFailedNotice";

const meta = {
	title: "pull-request/RefreshFailedNotice",
	component: RefreshFailedNotice,
	parameters: { fullBleed: true },
	args: { retrying: false, onRetry: action("retry") },
} satisfies Meta<typeof RefreshFailedNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const Retrying: Story = { args: { retrying: true } };
