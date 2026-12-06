import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { PULL_REQUEST_STATUS } from "@/screens/(authenticated)/workspace/[id]/utils/pullRequest";
import { WorkspaceLead } from "./WorkspaceLead";

function pullRequest(status: keyof typeof PULL_REQUEST_STATUS) {
	return {
		icon: PULL_REQUEST_STATUS[status].icon,
		ink: PULL_REQUEST_STATUS[status].ink,
		label: "Pull request #4182",
		onPress: action("open pull request"),
	};
}

const meta = {
	title: "home/WorkspaceLead",
	component: WorkspaceLead,
	args: { attention: null, creating: false, failed: false, pullRequest: null },
} satisfies Meta<typeof WorkspaceLead>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Working: Story = { args: { attention: "working" } };

export const NeedsInput: Story = { args: { attention: "permission" } };

export const Failed: Story = { args: { failed: true } };

export const ReadyForReview: Story = { args: { attention: "review" } };

export const OpenPullRequest: Story = {
	args: { pullRequest: pullRequest("open") },
};

export const DraftPullRequest: Story = {
	args: { pullRequest: pullRequest("draft") },
};

/** Waiting in the merge queue. */
export const QueuedPullRequest: Story = {
	args: { pullRequest: pullRequest("queued") },
};

export const MergedPullRequest: Story = {
	args: { pullRequest: pullRequest("merged") },
};

export const ClosedPullRequest: Story = {
	args: { pullRequest: pullRequest("closed") },
};
