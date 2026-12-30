import type { Meta, StoryObj } from "@storybook/react-native";
import {
	CloudOff,
	Plus,
	SquareTerminal,
	TriangleAlert,
	WifiOff,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { action } from "storybook/actions";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { WorkspacePlaceholder } from "./WorkspacePlaceholder";

const meta = {
	title: "workspace/WorkspacePlaceholder",
	component: WorkspacePlaceholder,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[480px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		icon: CloudOff,
		title: "This workspace's host is offline",
		body: "It will reconnect on its own once the machine is back. Pull to check again.",
		refreshing: false,
		onRefresh: action("refresh"),
	},
} satisfies Meta<typeof WorkspacePlaceholder>;

export default meta;

type Story = StoryObj<typeof meta>;

export const HostOffline: Story = {};

export const HostUnchecked: Story = {
	args: {
		icon: WifiOff,
		title: "Can’t check this workspace’s host",
		body: "We couldn’t reach this host. Check your connection and try again.",
		action: (
			<Button onPress={action("try again")} variant="secondary">
				<Text>Try again</Text>
			</Button>
		),
	},
};

/** Pulled down: the refresh spinner shows. */
export const Refreshing: Story = { args: { refreshing: true } };

export const NoSessions: Story = {
	args: {
		icon: SquareTerminal,
		title: "No sessions yet",
		body: "Start an agent or a terminal to begin working in this workspace.",
		action: (
			<Pressable
				accessibilityRole="button"
				className="bg-secondary h-[38px] flex-row items-center justify-center gap-1.5 rounded-md px-5 active:opacity-80"
				onPress={action("start a session")}
			>
				<Icon as={Plus} className="text-foreground size-4" />
				<Text className="font-medium text-[15px]">Start a session</Text>
			</Pressable>
		),
	},
};

export const SessionsFailed: Story = {
	args: {
		icon: TriangleAlert,
		title: "Could not load the sessions",
		body: undefined,
		action: (
			<Pressable
				accessibilityRole="button"
				className="bg-secondary h-[38px] items-center justify-center rounded-md px-5 active:opacity-80"
				onPress={action("try again")}
			>
				<Text className="font-medium text-[15px]">Try again</Text>
			</Pressable>
		),
	},
};

export const HostNeedsUpdate: Story = {
	args: {
		icon: TriangleAlert,
		title: "This host needs an update",
		body: "Kiet's MacBook Pro is running host service 0.41.2 — this app needs 0.44.0 or newer. Update Paradev on that machine.",
	},
};

/** Title only. */
export const TitleOnly: Story = {
	args: { icon: undefined, body: undefined, title: "Connecting to host…" },
};
