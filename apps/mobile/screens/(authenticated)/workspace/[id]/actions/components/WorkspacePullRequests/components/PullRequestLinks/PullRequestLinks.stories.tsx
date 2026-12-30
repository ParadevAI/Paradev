import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { WorkspacePullRequest } from "../../../../../hooks/useWorkspacePullRequest";
import { PullRequestLinks } from "./PullRequestLinks";

const pullRequest = (
	prNumber: number,
	title: string,
	state: WorkspacePullRequest["state"],
): WorkspacePullRequest => ({
	key: `paradevai/paradev#${prNumber}`,
	repoOwner: "paradevai",
	repoName: "paradev",
	prNumber,
	url: `https://github.com/paradevai/paradev/pull/${prNumber}`,
	title,
	state,
	isDraft: state === "draft",
	headBranch: "kiet/relay-reconnect",
	mergedAt: null,
	linkedAt: 1_780_412_400_000,
	isCurrent: false,
});

const meta = {
	title: "workspace/PullRequestLinks",
	component: PullRequestLinks,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<PullRequestLinks {...args} />
		</View>
	),
	args: {
		pullRequests: [
			pullRequest(11204, "Reconnect the relay after sleep", "open"),
			pullRequest(11180, "Show the wake state on a cloud row", "merged"),
		],
		onOpen: action("open"),
	},
} satisfies Meta<typeof PullRequestLinks>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const EveryState: Story = {
	args: {
		pullRequests: [
			pullRequest(11204, "Reconnect the relay after sleep", "open"),
			pullRequest(11199, "Try a shorter backoff", "draft"),
			pullRequest(11190, "Keep the terminal open across an update", "queued"),
			pullRequest(11180, "Show the wake state on a cloud row", "merged"),
			pullRequest(11172, "Poll presence every second", "closed"),
		],
	},
};

export const LongTitle: Story = {
	args: {
		pullRequests: [
			pullRequest(
				11204,
				"Move every cloud workspace status write for wake, stop and archive into one transaction with a version check",
				"open",
			),
		],
	},
};
