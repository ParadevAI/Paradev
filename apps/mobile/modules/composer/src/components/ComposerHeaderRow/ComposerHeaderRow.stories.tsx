import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ComposerHeaderRow } from "./ComposerHeaderRow";

const meta = {
	title: "modules/ComposerHeaderRow",
	component: ComposerHeaderRow,
	args: {
		chips: [
			{ id: "place", label: "Cloud" },
			{ id: "project", label: "relay-api", avatar: true },
			{ id: "environment", label: "relay-api" },
		],
		cloudSettings: {
			changed: false,
			label: "Cloud settings: branch main, size Medium",
		},
		onChipPress: action("chip"),
		onCloudSettingsPress: action("cloud settings"),
	},
} satisfies Meta<typeof ComposerHeaderRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Another branch or size than the default puts a dot on the icon. */
export const Changed: Story = {
	args: {
		cloudSettings: {
			changed: true,
			label: "Cloud settings: branch feat/login, size Medium, changed",
		},
	},
};

/** The icon keeps its place. */
export const LongestNames: Story = {
	args: {
		chips: [
			{ id: "place", label: "Cloud" },
			{
				id: "project",
				label: "customer-notifications-delivery-service",
				avatar: true,
			},
			{
				id: "environment",
				label: "Integration tests with Postgres and Redis",
			},
		],
	},
};

/** A session on a host has no cloud settings. */
export const Host: Story = {
	args: {
		chips: [
			{ id: "place", label: "MacBook Pro" },
			{ id: "project", label: "relay-api", avatar: true },
			{ id: "branch", label: "main", muted: true },
		],
		cloudSettings: undefined,
	},
};
