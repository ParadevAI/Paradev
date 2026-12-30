import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { FadeOut } from "./FadeOut";

const meta = {
	title: "pull-request/FadeOut",
	component: FadeOut,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-40 w-full overflow-hidden px-4">
				<Text className="text-[15px] leading-6">
					The updater restarted the host service while a terminal was open, so
					every running agent lost its session. The host service now stays up
					across an app update, and the new version takes over the next time no
					terminal is attached. A stale service from an older release is still
					replaced at launch, because it cannot answer the new procedures.
				</Text>
				<Story />
			</View>
		),
	],
	args: { height: 64 },
} satisfies Meta<typeof FadeOut>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
