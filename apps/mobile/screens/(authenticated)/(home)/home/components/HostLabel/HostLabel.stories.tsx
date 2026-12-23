import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { HostLabel } from "./HostLabel";

const LAST_SEEN_AT = Date.now() - 3 * 60 * 60 * 1000;

const retry = async () => {
	action("try again")();
};

const meta = {
	title: "home/HostLabel",
	component: HostLabel,
	parameters: { fullBleed: true },
	args: { name: "Kiet's MacBook Pro", status: "online" },
} satisfies Meta<typeof HostLabel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Online: Story = {};

export const Offline: Story = { args: { status: "offline", lastSeenAt: null } };

/** The relative time is read against the device clock, so its words change. */
export const OfflineWithLastSeen: Story = {
	args: { status: "offline", lastSeenAt: LAST_SEEN_AT, onRetry: retry },
};

export const CantCheck: Story = {
	args: { status: "unknown", onRetry: retry },
};

export const Collapsible: Story = {
	args: { onToggle: action("toggle"), count: 12 },
};

export const CollapsedNeedsInput: Story = {
	args: {
		onToggle: action("toggle"),
		collapsed: true,
		count: 3,
		attention: "permission",
	},
};

export const CollapsedOffline: Story = {
	args: {
		status: "offline",
		lastSeenAt: null,
		onToggle: action("toggle"),
		collapsed: true,
		count: 7,
	},
};

export const LongName: Story = {
	args: {
		name: "build-server-04.eu-central.internal.example.com",
		status: "unknown",
		onRetry: retry,
		onToggle: action("toggle"),
		count: 128,
	},
};
