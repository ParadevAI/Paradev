import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Row } from "./Row";

const meta = {
	title: "pull-request/Row",
	component: Row,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<Row {...args} />
		</View>
	),
	args: { label: "Started", value: "Aug 15, 2026, 8:30 AM" },
} satisfies Meta<typeof Row>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoValue: Story = { args: { label: "Completed", value: "—" } };
