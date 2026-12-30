import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { AgentOptionsList } from "./AgentOptionsList";

const MODELS = [
	{ id: "opus", label: "Opus", group: "Latest" },
	{ id: "sonnet", label: "Sonnet", group: "Latest" },
	{ id: "opus-4-8", label: "Opus 4.8", group: "Pinned releases" },
];
const EFFORTS = [
	{ id: "low", label: "Low" },
	{ id: "medium", label: "Medium" },
	{ id: "high", label: "High" },
];

const meta = {
	title: "shared/AgentOptionsList",
	component: AgentOptionsList,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<AgentOptionsList {...args} />
		</View>
	),
	args: {
		models: MODELS,
		model: MODELS[0],
		efforts: EFFORTS,
		effort: EFFORTS[1],
		onPickModel: action("pick model"),
		onPickEffort: action("pick effort"),
		onOpenGroup: action("open group"),
	},
} satisfies Meta<typeof AgentOptionsList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The pick is a pinned release, so its group row names it. */
export const PinnedRelease: Story = { args: { model: MODELS[2] } };

export const NoEffort: Story = {
	args: { efforts: [], effort: undefined },
};

/** An agent with only an effort flag. */
export const OnlyEffort: Story = {
	args: { models: undefined, model: undefined },
};
