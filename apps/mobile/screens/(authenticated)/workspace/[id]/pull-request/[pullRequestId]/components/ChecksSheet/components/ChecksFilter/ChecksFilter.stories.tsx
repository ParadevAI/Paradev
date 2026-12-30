import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ChecksFilter } from "./ChecksFilter";

const meta = {
	title: "pull-request/ChecksFilter",
	component: ChecksFilter,
	parameters: { fullBleed: true },
	args: {
		value: "all",
		onChange: action("change"),
		options: [
			{ value: "all", label: "All", count: 12 },
			{ value: "failed", label: "Failed", count: 2 },
			{ value: "running", label: "Running", count: 3 },
			{ value: "passed", label: "Passed", count: 7 },
		],
	},
} satisfies Meta<typeof ChecksFilter>;

export default meta;

type Story = StoryObj<typeof meta>;

export const All: Story = {};

export const Failed: Story = { args: { value: "failed" } };
