import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { WorkspaceCreateFailedState } from "./WorkspaceCreateFailedState";

const meta = {
	title: "workspace/WorkspaceCreateFailedState",
	component: WorkspaceCreateFailedState,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[560px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		subtitle: "superset · kiet/hide-archived-workspaces",
		failure: {
			outcome: "failed",
			message:
				"Branch kiet/hide-archived-workspaces is already checked out in another worktree.",
		},
		checking: false,
		prompt: "Hide archived workspaces from the list endpoint",
		onRetry: action("retry"),
		onDismiss: action("back to home"),
	},
} satisfies Meta<typeof WorkspaceCreateFailedState>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The host said no: Try again leads. */
export const Failed: Story = {};

/** No answer from the host: the workspace may exist, so Back to Home leads. */
export const NoAnswer: Story = {
	args: {
		failure: {
			outcome: "unknown",
			message: "The host stopped answering before the workspace was created.",
		},
	},
};

/** Asking the host whether the create landed after all. */
export const Checking: Story = {
	args: {
		checking: true,
		failure: {
			outcome: "unknown",
			message: "The host stopped answering before the workspace was created.",
		},
	},
};

export const WithoutPrompt: Story = { args: { prompt: "" } };

/** A long branch and the raw git output. */
export const LongError: Story = {
	args: {
		subtitle:
			"superset · kiet/move-cloud-workspace-status-writes-into-one-transaction",
		failure: {
			outcome: "failed",
			message:
				"git worktree add failed: Preparing worktree (new branch 'kiet/move-cloud-workspace-status-writes-into-one-transaction')\nfatal: could not create directory of '/Users/kiet/.paradev/worktrees/superset/move-cloud-workspace-status-writes-into-one-transaction': No space left on device",
		},
	},
};
