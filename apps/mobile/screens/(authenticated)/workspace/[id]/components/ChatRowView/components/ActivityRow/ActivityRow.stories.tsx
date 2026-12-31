import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import {
	EDIT_ROUTER,
	itemRow,
	READ_ROUTER,
	RUN_TESTS_RUNNING,
	SEARCH_CALLERS,
	STARTED_AT_MS,
	toolCall,
} from "../../fixtures";
import { ActivityRow } from "./ActivityRow";

const THOUGHT = {
	id: "reasoning-1",
	kind: "reasoning" as const,
	startedAtMs: STARTED_AT_MS,
	text: "The filter belongs in listWorkspaces, not in each caller.",
};

const WORKING = {
	startedAtMs: Date.now() - 72_000,
	phase: "working" as const,
	live: true,
	inputRequested: false,
};

const meta = {
	title: "workspace/ActivityRow",
	component: ActivityRow,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		rows: [
			{
				kind: "tool_run",
				key: "run-1",
				items: [READ_ROUTER, SEARCH_CALLERS],
			},
			itemRow(EDIT_ROUTER),
		],
		onPress: action("open activity"),
	},
} satisfies Meta<typeof ActivityRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Finished: the step count and the last tool title. */
export const Finished: Story = {};

export const OneStep: Story = { args: { rows: [itemRow(READ_ROUTER)] } };

/** A tool is still running, so the turn's clock replaces the count. */
export const Live: Story = {
	args: {
		rows: [itemRow(READ_ROUTER), itemRow(RUN_TESTS_RUNNING)],
		working: WORKING,
	},
};

/** The agent is thinking and has used no tool, so no title follows. */
export const LiveWithoutTool: Story = {
	args: { rows: [itemRow(THOUGHT)], working: WORKING },
};

export const LongToolTitle: Story = {
	args: {
		rows: [
			itemRow(READ_ROUTER),
			itemRow(
				toolCall("tool-long", {
					title:
						"bun test packages/trpc/src/router/workspace/workspace.test.ts --timeout 5000",
					toolKind: "execute",
				}),
			),
		],
	},
};
