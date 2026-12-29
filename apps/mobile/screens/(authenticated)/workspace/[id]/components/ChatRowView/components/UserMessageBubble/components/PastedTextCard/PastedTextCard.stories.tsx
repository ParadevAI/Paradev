import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { PastedTextCard } from "./PastedTextCard";

const meta = {
	title: "workspace/PastedTextCard",
	component: PastedTextCard,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		text: [
			'error: script "typecheck" exited with code 2',
			"apps/mobile/hooks/useCloudWorkspaces/useCloudWorkspaces.ts(31,3): error TS2322",
			"  Type 'undefined' is not assignable to type 'string | null'.",
		].join("\n"),
	},
} satisfies Meta<typeof PastedTextCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Closed; a tap opens the text. */
export const Default: Story = {};

export const OneLine: Story = {
	args: { text: "ECONNREFUSED 127.0.0.1:8787" },
};
