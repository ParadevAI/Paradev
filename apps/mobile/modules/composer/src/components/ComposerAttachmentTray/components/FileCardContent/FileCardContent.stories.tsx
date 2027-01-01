import type { Meta, StoryObj } from "@storybook/react-native";
import { ActivityIndicator, View } from "react-native";
import { FileCardContent } from "./FileCardContent";

const meta = {
	title: "modules/FileCardContent",
	component: FileCardContent,
	decorators: [
		(Story) => (
			<View className="h-16 w-32 justify-between overflow-hidden rounded-lg bg-neutral-800 p-2">
				<Story />
			</View>
		),
	],
	args: {
		uri: "file:///var/mobile/Containers/Data/Application/Documents/schema.sql",
		name: "schema.sql",
	},
} satisfies Meta<typeof FileCardContent>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No thumbnail for this type: the glyph shows. */
export const Default: Story = {};

export const Uploading: Story = {
	args: { badge: <ActivityIndicator color="#a3a3a3" size="small" /> },
};

export const LongName: Story = {
	args: { name: "host-service-crash-report-2026-12-07T12-00-00.log" },
};
