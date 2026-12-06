import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { Icon } from "@/components/ui/icon";
import { CloudIcon } from "../CloudIcon";
import { ListRow } from "../ListRow";
import { ListRowValue } from "./ListRowValue";

const meta = {
	title: "shared/ListRowValue",
	component: ListRowValue,
	parameters: { fullBleed: true },
	args: { value: "Claude Code" },
	render: (args) => (
		<View className="px-4">
			<ListRow
				label="Default agent"
				trailing={<ListRowValue {...args} />}
				onPress={action("press")}
				isLast
			/>
		</View>
	),
} satisfies Meta<typeof ListRowValue>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoChevron: Story = { args: { chevron: false } };

export const WithAccessory: Story = {
	args: {
		value: "Cloud",
		accessory: (
			<Icon
				as={CloudIcon}
				className="text-muted-foreground size-4"
				strokeWidth={2}
			/>
		),
	},
};

/** A long value truncates to one line. */
export const LongValue: Story = {
	args: { value: "paradev-ai/superset-monorepo-with-a-long-name" },
};
