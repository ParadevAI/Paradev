import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { HostOfflineNotice } from "./HostOfflineNotice";

const meta = {
	title: "home/HostOfflineNotice",
	component: HostOfflineNotice,
	parameters: { fullBleed: true },
	args: {
		hostName: "Kiet's MacBook Pro",
		lastSeen: "2 hours ago",
		checking: false,
		onRetry: action("retry"),
		onSwitchHost: action("switch host"),
	},
} satisfies Meta<typeof HostOfflineNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Checking: Story = { args: { checking: true } };

/** The only host: there is nothing to switch to. */
export const OnlyHost: Story = { args: { onSwitchHost: undefined } };

export const LongName: Story = {
	args: { hostName: "Build server in the Frankfurt office rack 14" },
};
