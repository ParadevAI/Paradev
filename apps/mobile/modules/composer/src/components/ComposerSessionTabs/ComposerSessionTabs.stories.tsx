import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { ComposerSessionTab } from "../../Composer.types";
import { ComposerSessionTabs } from "./ComposerSessionTabs";

const LABELS = {
	rename: "Rename",
	copyId: "Copy ID",
	close: "Close session",
	newSession: "New session",
	allSessions: "All sessions",
	scrollToStart: "Scroll to start",
};

const TABS: ComposerSessionTab[] = [
	{ id: "s1", label: "Fix relay reconnect", selected: true },
	{ id: "s2", label: "zsh" },
];

const meta = {
	title: "modules/ComposerSessionTabs",
	component: ComposerSessionTabs,
	parameters: { fullBleed: true },
	args: {
		tabs: TABS,
		labels: LABELS,
		onSelect: action("select"),
		onClose: action("close"),
		onRename: action("rename"),
		onCopyId: action("copy id"),
		onNewSession: action("new session"),
		onAllSessions: action("all sessions"),
	},
	render: (args) => (
		<View className="px-3">
			<ComposerSessionTabs {...args} />
		</View>
	),
} satisfies Meta<typeof ComposerSessionTabs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Working and permission ping. */
export const Attention: Story = {
	args: {
		tabs: [
			{
				id: "s1",
				label: "Migrate billing",
				selected: true,
				attention: "working",
			},
			{ id: "s2", label: "Upgrade Expo", attention: "permission" },
		],
	},
};

/** Failed pings; review is static. */
export const FailedAndReview: Story = {
	args: {
		tabs: [
			{ id: "s1", label: "Flaky e2e", selected: true, attention: "failed" },
			{ id: "s2", label: "Sidebar tags", attention: "review" },
		],
	},
};

export const LongLabels: Story = {
	args: {
		tabs: [
			{
				id: "s1",
				label: "Move cron jobs from Upstash to Vercel schedules",
				selected: true,
			},
			{ id: "s2", label: "Investigate host-service memory growth on Linux" },
		],
	},
};

/** More tabs than fit: the strip runs under the trailing controls and scrolls. */
export const Overflowing: Story = {
	args: {
		tabs: [
			{ id: "s1", label: "Fix relay reconnect", selected: true },
			{ id: "s2", label: "Review #10571" },
			{ id: "s3", label: "zsh" },
			{ id: "s4", label: "Upgrade Expo", attention: "permission" },
			{ id: "s5", label: "Sidebar tags", attention: "review" },
			{ id: "s6", label: "bun test" },
			{ id: "s7", label: "Storybook stories" },
		],
	},
};
