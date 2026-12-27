import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { WorkspaceCreatingState } from "./WorkspaceCreatingState";

/**
 * A start time in the future keeps the elapsed clock at 0:00, so the steps
 * do not move on their own.
 */
const JUST_STARTED = 4_102_444_800_000;

const meta = {
	title: "workspace/WorkspaceCreatingState",
	component: WorkspaceCreatingState,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[520px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		subtitle: "superset · kiet/hide-archived-workspaces",
		agentLabel: "Claude Code",
		startedAt: JUST_STARTED,
		workspaceResolved: false,
		isSession: false,
		onBackHome: action("back to home"),
	},
} satisfies Meta<typeof WorkspaceCreatingState>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A new worktree, on its first step. */
export const NewWorktree: Story = {};

/** The host registered the workspace; only the agent launch is left. */
export const StartingAgent: Story = { args: { workspaceResolved: true } };

/** A session in an existing workspace has one setup step. */
export const NewSession: Story = {
	args: { isSession: true, subtitle: "superset · main", agentLabel: "Codex" },
};
