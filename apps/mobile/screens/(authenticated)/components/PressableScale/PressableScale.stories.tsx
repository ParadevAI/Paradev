import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { Text } from "@/components/ui/text";
import { PressableScale } from "./PressableScale";

const meta = {
	title: "shared/PressableScale",
	component: PressableScale,
	parameters: { fullBleed: true },
	args: { onPress: action("press") },
	render: (args) => (
		<PressableScale
			{...args}
			className="border-border mx-3 flex-row items-center gap-3 rounded-xl border px-3.5 py-3"
		>
			<View className="flex-1 gap-0.5">
				<Text className="font-medium text-base">Request changes</Text>
				<Text className="text-muted-foreground text-sm">
					Submit feedback that must be addressed before merging
				</Text>
			</View>
		</PressableScale>
	),
} satisfies Meta<typeof PressableScale>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Press and hold: the row scales down and a highlight fades in. */
export const Row: Story = {};

export const PrimaryButton: Story = {
	render: (args) => (
		<PressableScale
			{...args}
			className="bg-primary mx-3 items-center rounded-xl py-3"
		>
			<Text className="text-primary-foreground font-semibold text-base">
				Submit review
			</Text>
		</PressableScale>
	),
};
