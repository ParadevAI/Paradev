import type { Meta, StoryObj } from "@storybook/react-native";
import { VOICE_SPEEDS, VOICE_VOICES } from "@superset/shared/voice";
import { View } from "react-native";
import { action } from "storybook/actions";
import { OptionChips } from "./OptionChips";

const REASONING = [
	{ value: "minimal", label: "Minimal" },
	{ value: "low", label: "Low" },
	{ value: "medium", label: "Medium" },
	{ value: "high", label: "High" },
	{ value: "xhigh", label: "Extra high" },
];

const SPEED = VOICE_SPEEDS.map((value) => ({ value, label: `${value}×` }));

const VOICE = VOICE_VOICES.map((value) => ({
	value,
	label: value.charAt(0).toUpperCase() + value.slice(1),
}));

const meta = {
	title: "voice/OptionChips",
	parameters: { fullBleed: true },
	args: { title: "Reasoning", options: REASONING, value: "medium" },
	render: ({ title, options, value }) => (
		<View className="px-5">
			<OptionChips
				onChange={action("change")}
				options={options}
				title={title}
				value={value}
			/>
		</View>
	),
} satisfies Meta<{
	title: string;
	options: ReadonlyArray<{ value: string | number; label: string }>;
	value: string | number;
}>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Reasoning: Story = {};

/** Number values. */
export const Speed: Story = {
	args: { title: "Speed", options: SPEED, value: 1 },
};

/** Ten options wrap onto more lines. */
export const Voice: Story = {
	args: { title: "Voice", options: VOICE, value: "marin" },
};
