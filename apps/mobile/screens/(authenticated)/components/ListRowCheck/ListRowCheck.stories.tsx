import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ListRow } from "../ListRow";
import { ListRowCheck } from "./ListRowCheck";

const meta = {
	title: "shared/ListRowCheck",
	component: ListRowCheck,
	parameters: { fullBleed: true },
	args: { visible: true },
	render: (args) => (
		<View className="px-4">
			<ListRow
				label="Paradev"
				trailing={<ListRowCheck {...args} />}
				onPress={action("press")}
				isLast
			/>
		</View>
	),
} satisfies Meta<typeof ListRowCheck>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Checked: Story = {};

export const Unchecked: Story = { args: { visible: false } };
