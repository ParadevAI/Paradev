import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { ApprovalDetail } from "./ApprovalDetail";

const meta = {
	title: "workspace/ApprovalDetail",
	component: ApprovalDetail,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		detail: [{ type: "text", text: "This changes the database schema." }],
	},
} satisfies Meta<typeof ApprovalDetail>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Changes: Story = {
	args: {
		detail: [
			{
				type: "diff",
				path: "apps/api/src/timeouts.ts",
				oldText: "export const TIMEOUT_MS = 5_000;\n",
				newText: "export const TIMEOUT_MS = 30_000;\n",
			},
		],
	},
};
