import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import {
	EDIT_ROUTER,
	READ_ROUTER,
	RUN_TESTS_RUNNING,
	SEARCH_CALLERS,
	TYPECHECK_FAILED,
	toolCall,
} from "../../fixtures";
import { ToolCallItem } from "./ToolCallItem";

const meta = {
	title: "workspace/ToolCallItem",
	component: ToolCallItem,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: { item: READ_ROUTER },
} satisfies Meta<typeof ToolCallItem>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Tap the row to open the file text. */
export const Read: Story = {};

export const Search: Story = { args: { item: SEARCH_CALLERS } };

/** A diff shows the path and the new text. */
export const Edit: Story = { args: { item: EDIT_ROUTER } };

/** Spinner while the command runs. */
export const Running: Story = { args: { item: RUN_TESTS_RUNNING } };

export const Failed: Story = { args: { item: TYPECHECK_FAILED } };

/** No title: the tool name stands in, and there is nothing to open. */
export const NoTitleNoOutput: Story = {
	args: {
		item: toolCall("tool-fetch", {
			title: "",
			toolKind: "fetch",
			toolName: "WebFetch",
		}),
	},
};
