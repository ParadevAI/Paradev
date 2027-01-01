import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { CloudSettingsOptions } from "./CloudSettingsOptions";

const meta = {
	title: "home/CloudSettingsOptions",
	component: CloudSettingsOptions,
	parameters: { fullBleed: true },
	args: {
		branch: "main",
		environments: "answered",
		environmentsRefusal: null,
		sizes: [
			{ size: "small", name: "Small", spec: "2 vCPU · 4 GB" },
			{ size: "medium", name: "Medium", spec: "4 vCPU · 8 GB" },
			{ size: "large", name: "Large", spec: "8 vCPU · 16 GB" },
		],
		size: "medium",
		sizesFailed: false,
		canReset: false,
		onOpenBranches: action("open branches"),
		onPickSize: action("pick size"),
		onRetryEnvironments: action("retry environments"),
		onRetrySizes: action("retry sizes"),
		onReset: action("reset"),
	},
	render: (args) => (
		<View className="px-6">
			<CloudSettingsOptions {...args} />
		</View>
	),
} satisfies Meta<typeof CloudSettingsOptions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Defaults: Story = {};

/** A branch and a size of its own, so there is something to reset. */
export const Changed: Story = {
	args: { branch: "feat/login", size: "large", canReset: true },
};

export const LongBranch: Story = {
	args: {
		branch:
			"kiet/a-very-long-branch-name-for-the-relay-retry-path-and-its-tests",
		canReset: true,
	},
};

export const EnvironmentsLoading: Story = {
	args: { branch: null, environments: "loading" },
};

export const EnvironmentsFailed: Story = {
	args: { branch: null, environments: "failed" },
};

export const EnvironmentsRefused: Story = {
	args: {
		branch: null,
		environments: "failed",
		environmentsRefusal: "Cloud usage is used up for this period.",
	},
};

export const NoEnvironments: Story = { args: { branch: null } };

export const SizesLoading: Story = { args: { sizes: [], size: null } };

export const SizesFailed: Story = {
	args: { sizes: [], size: null, sizesFailed: true },
};
