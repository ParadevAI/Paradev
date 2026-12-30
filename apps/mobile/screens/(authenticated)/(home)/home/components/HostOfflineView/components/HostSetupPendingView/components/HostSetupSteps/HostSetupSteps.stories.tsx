import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { HostSetupSteps } from "./HostSetupSteps";

const meta = {
	title: "home/HostSetupSteps",
	component: HostSetupSteps,
	parameters: { fullBleed: true },
	args: { hostName: "Kiet's MacBook Pro", onOpenGuide: action("open guide") },
} satisfies Meta<typeof HostSetupSteps>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Found, but never connected: the spinner waits for the first connection. */
export const Default: Story = {};

export const LongName: Story = {
	args: { hostName: "Build server in the Frankfurt office rack 14" },
};
