import type { Meta, StoryObj } from "@storybook/react-native";
import { FileText, ListEnd } from "lucide-react-native";
import { action } from "storybook/actions";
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

export const LabelOnly: Story = {
	args: { label: "Queued", count: undefined, icon: undefined },
};
