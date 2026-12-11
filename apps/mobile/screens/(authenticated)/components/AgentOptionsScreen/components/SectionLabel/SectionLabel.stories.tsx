import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { OptionRow } from "../../../OptionRow";
import { SectionLabel } from "./SectionLabel";

const meta = {
	title: "shared/SectionLabel",
	component: SectionLabel,
	parameters: { fullBleed: true },
	args: { label: "Effort" },
	render: (args) => (
		<View className="px-6">
			<SectionLabel {...args} />
			<OptionRow
				label="Default"
				detail="Medium"
				isSelected
				onPress={action("default")}
				phLabel="new-session-effort-row"
			/>
			<OptionRow
				label="High"
				isSelected={false}
				onPress={action("high")}
				phLabel="new-session-effort-row"
			/>
		</View>
	),
} satisfies Meta<typeof SectionLabel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
