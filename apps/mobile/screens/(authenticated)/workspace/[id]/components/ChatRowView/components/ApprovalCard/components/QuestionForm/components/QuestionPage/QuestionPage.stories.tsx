import type { Meta, StoryObj } from "@storybook/react-native";
import type { FormField } from "@superset/chat/protocol";
import { View } from "react-native";
import { action } from "storybook/actions";
import { QuestionPage } from "./QuestionPage";

const REGION_FIELD: FormField = {
	id: "region",
	title: "Region",
	input: "single",
	options: [
		{ value: "iad", label: "US East", description: "Ashburn, Virginia" },
		{ value: "fra", label: "Europe", description: "Frankfurt, Germany" },
		{ value: "sin", label: "Asia", description: "Singapore" },
	],
};

const REGION_OTHER: FormField = {
	id: "region_custom",
	title: "Other region",
	input: "text",
};

const PLATFORMS_FIELD: FormField = {
	id: "platforms",
	title: "Platforms",
	input: "multi",
	options: [
		{ value: "ios", label: "iOS" },
		{ value: "android", label: "Android" },
		{ value: "web", label: "Web" },
	],
};

const RETRIES_FIELD: FormField = {
	id: "retries",
	title: "Retries",
	input: "integer",
};

const meta = {
	title: "workspace/QuestionPage",
	component: QuestionPage,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		page: { field: REGION_FIELD },
		question: "Where should the sandbox run?",
		choices: REGION_FIELD.options ?? [],
		values: {},
		disabled: false,
		onPick: action("pick"),
		onType: action("type"),
		onEnter: action("enter"),
	},
} satisfies Meta<typeof QuestionPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SingleChoice: Story = {};

export const SingleChoicePicked: Story = {
	args: { values: { region: "fra" } },
};

/** The agent sent a `_custom` field, so a free answer follows the options. */
export const WithOtherAnswer: Story = {
	args: {
		page: { field: REGION_FIELD, other: REGION_OTHER },
		values: { region_custom: "São Paulo" },
	},
};

export const MultiSelect: Story = {
	args: {
		page: { field: PLATFORMS_FIELD },
		question: "Which platforms should the build cover?",
		choices: PLATFORMS_FIELD.options ?? [],
		values: { platforms: ["ios", "web"] },
	},
};

export const FreeText: Story = {
	args: {
		page: {
			field: { id: "branch", title: "Branch", input: "text" },
		},
		question: "What should the new branch be called?",
		choices: [],
	},
};

/** A whole number was asked for and the answer is not one. */
export const InvalidNumber: Story = {
	args: {
		page: { field: RETRIES_FIELD },
		question: "How many times should a failed job retry?",
		choices: [],
		values: { retries: "2.5" },
	},
};

/** Sending, or a read-only view. */
export const Disabled: Story = {
	args: { values: { region: "iad" }, disabled: true },
};
