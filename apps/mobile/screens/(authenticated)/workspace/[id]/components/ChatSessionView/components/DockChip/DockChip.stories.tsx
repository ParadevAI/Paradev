import type { Meta, StoryObj } from "@storybook/react-native";
import { Activity, FileText, ListEnd } from "lucide-react-native";
import { action } from "storybook/actions";
import { Text } from "@/components/ui/text";
import { PULL_REQUEST_STATUS } from "../../../../utils/pullRequest";
import { Diffstat } from "../../../Diffstat";
import { DockChip } from "./DockChip";

const meta = {
	title: "workspace/DockChip",
	component: DockChip,
	args: {
		label: "Queued",
		count: 2,
		icon: ListEnd,
		onPress: action("press"),
	},
} satisfies Meta<typeof DockChip>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Queued: Story = {};

export const QueuePaused: Story = { args: { label: "Queue paused" } };

/** The pull request chip: status mark and diffstat. */
export const PullRequest: Story = {
	args: {
		label: "1 PR",
		count: undefined,
		icon: PULL_REQUEST_STATUS.open.icon,
		iconClassName: PULL_REQUEST_STATUS.open.ink,
		children: (
			<Diffstat additions={128} deletions={37} className="text-[15px]" />
		),
	},
};

export const MergedPullRequests: Story = {
	args: {
		label: "3 PRs",
		count: undefined,
		icon: PULL_REQUEST_STATUS.merged.icon,
		iconClassName: PULL_REQUEST_STATUS.merged.ink,
	},
};

export const Pages: Story = {
	args: { label: "2 pages", count: undefined, icon: FileText },
};

/** Background work: the count and the age of the oldest task. */
export const RunningTasks: Story = {
	args: {
		label: "Running",
		count: 3,
		icon: Activity,
		iconClassName: "text-amber-500",
		children: (
			<Text className="text-muted-foreground/60 text-[15px]">20m ago</Text>
		),
	},
};

export const LabelOnly: Story = {
	args: { label: "Queued", count: undefined, icon: undefined },
};
