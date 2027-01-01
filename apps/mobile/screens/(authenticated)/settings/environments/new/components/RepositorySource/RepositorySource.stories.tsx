import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { RepositorySource } from "./RepositorySource";

const meta = {
	title: "settings/RepositorySource",
	component: RepositorySource,
	args: {
		count: 24,
		isOpening: false,
		isRefreshing: false,
		onAddMore: action("add more"),
		onRefresh: action("refresh"),
	},
} satisfies Meta<typeof RepositorySource>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Several: Story = {};

export const One: Story = { args: { count: 1 } };

export const None: Story = { args: { count: 0 } };

export const Refreshing: Story = { args: { isRefreshing: true } };
