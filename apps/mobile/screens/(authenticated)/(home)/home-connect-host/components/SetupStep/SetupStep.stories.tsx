import type { Meta, StoryObj } from "@storybook/react-native";
import { COMPANY } from "@superset/shared/constants";
import { View } from "react-native";
import { SetupStep } from "./SetupStep";

const DOWNLOAD = `Download it at ${COMPANY.DOMAIN}/download.`;

const meta = {
	title: "home/SetupStep",
	component: SetupStep,
	args: {
		step: 1,
		title: "Install the desktop app",
		children: DOWNLOAD,
	},
	decorators: [
		(Story) => (
			<View className="w-full">
				<Story />
			</View>
		),
	],
} satisfies Meta<typeof SetupStep>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithDescription: Story = {};

export const TitleOnly: Story = {
	args: { step: 2, title: "Sign in to Acme Robotics", children: undefined },
};

/** The three steps as the connect-host screen lists them. */
export const AllSteps: Story = {
	render: () => (
		<View className="gap-4">
			<SetupStep step={1} title="Install the desktop app">
				{DOWNLOAD}
			</SetupStep>
			<SetupStep step={2} title="Sign in to Acme Robotics" />
			<SetupStep step={3} title="Allow access through the relay">
				Settings → Remote Access → “Allow remote access to this device via
				relay”.
			</SetupStep>
		</View>
	),
};
