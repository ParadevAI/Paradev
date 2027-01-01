import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { MachineSizeList } from "./MachineSizeList";

const meta = {
	title: "shared/MachineSizeList",
	component: MachineSizeList,
	parameters: { fullBleed: true },
	args: {
		options: [
			{ size: "small", name: "Small", spec: "2 vCPU · 4 GB" },
			{ size: "medium", name: "Medium", spec: "4 vCPU · 8 GB" },
			{ size: "large", name: "Large", spec: "8 vCPU · 16 GB" },
		],
		selectedSize: "medium",
		failed: false,
		onRetry: action("retry"),
		onSelect: action("select"),
	},
	render: (args) => (
		<View className="px-6">
			<MachineSizeList {...args} />
		</View>
	),
} satisfies Meta<typeof MachineSizeList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The box ran out of memory: the next size up is marked. */
export const Suggested: Story = { args: { suggestedSize: "large" } };

export const Resizing: Story = { args: { pendingSize: "large" } };

export const Loading: Story = { args: { options: [] } };

export const Failed: Story = { args: { options: [], failed: true } };
