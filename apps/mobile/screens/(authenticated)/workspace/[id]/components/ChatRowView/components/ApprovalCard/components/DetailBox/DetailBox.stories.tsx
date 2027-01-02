import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { DetailBox } from "./DetailBox";

const meta = {
	title: "workspace/DetailBox",
	component: DetailBox,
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
} satisfies Meta<typeof DetailBox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Past the height limit the detail scrolls. */
export const LongDiff: Story = {
	args: {
		detail: [
			{
				type: "diff",
				path: "apps/api/src/timeouts.ts",
				oldText: null,
				newText: Array.from(
					{ length: 30 },
					(_, index) => `export const STEP_${index + 1} = ${index + 1};`,
				).join("\n"),
			},
		],
	},
};
