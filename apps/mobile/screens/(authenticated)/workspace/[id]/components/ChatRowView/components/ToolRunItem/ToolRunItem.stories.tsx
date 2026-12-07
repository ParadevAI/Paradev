import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import {
	EDIT_ROUTER,
	READ_ROUTER,
	SEARCH_CALLERS,
	TYPECHECK_FAILED,
} from "../../fixtures";
import { ToolRunItem } from "./ToolRunItem";

const meta = {
	title: "workspace/ToolRunItem",
	component: ToolRunItem,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: { items: [READ_ROUTER, SEARCH_CALLERS, EDIT_ROUTER] },
} satisfies Meta<typeof ToolRunItem>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Tap to list the steps. */
export const Completed: Story = {};

export const WithFailedStep: Story = {
	args: { items: [READ_ROUTER, EDIT_ROUTER, TYPECHECK_FAILED] },
};
