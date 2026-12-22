import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import {
	EDIT_ROUTER,
	itemRow,
	READ_ROUTER,
	RUN_TESTS_RUNNING,
	SEARCH_CALLERS,
} from "../../fixtures";
import { ActivityRow } from "./ActivityRow";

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

/** A tool is still running, so the count becomes a shimmer. */
export const Live: Story = {
	args: { rows: [itemRow(READ_ROUTER), itemRow(RUN_TESTS_RUNNING)] },
};
