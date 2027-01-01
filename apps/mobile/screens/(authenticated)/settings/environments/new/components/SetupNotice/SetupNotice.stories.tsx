import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { SetupNotice } from "./SetupNotice";

const meta = {
	title: "settings/SetupNotice",
	component: SetupNotice,
	parameters: { fullBleed: true },
	args: { message: "Could not load repositories." },
} satisfies Meta<typeof SetupNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const MessageOnly: Story = {};

export const WithAction: Story = {
	args: {
		title: "Connect GitHub",
		message:
			"Cloud environments check out your repositories from GitHub. Install the Paradev GitHub App first; you only do this once.",
		children: (
			<Button onPress={action("install")}>
				<Text>Install GitHub App</Text>
			</Button>
		),
	},
};

export const WithDetail: Story = {
	args: {
		title: "Environment limit reached",
		message: "Your organization reached its environment limit.",
		detail: "5 of 5 environments",
	},
};
