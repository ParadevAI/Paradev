import type { Meta, StoryObj } from "@storybook/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { View } from "react-native";
import { HostPresenceUnknownView } from "./HostPresenceUnknownView";

const queryClient = new QueryClient();

const meta = {
	title: "home/HostPresenceUnknownView",
	component: HostPresenceUnknownView,
	parameters: { fullBleed: true },
	args: { hostName: "Kiet's MacBook Pro" },
	decorators: [
		(Story) => (
			<QueryClientProvider client={queryClient}>
				<View className="py-16">
					<Story />
				</View>
			</QueryClientProvider>
		),
	],
} satisfies Meta<typeof HostPresenceUnknownView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongHostName: Story = {
	args: { hostName: "build-server-04.eu-central.internal.example.com" },
};
