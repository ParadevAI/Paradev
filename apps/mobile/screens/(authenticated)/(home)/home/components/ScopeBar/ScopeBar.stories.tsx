import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ScopeBar } from "./ScopeBar";

const meta = {
	title: "home/ScopeBar",
	component: ScopeBar,
	parameters: { fullBleed: true },
	args: {
		scope: "host",
		label: "Kiet's MacBook Pro",
		hostOnline: true,
		sortLabel: "Recent",
		onPressScope: action("press scope"),
		onPressSort: action("press sort"),
		needsMe: null,
	},
} satisfies Meta<typeof ScopeBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const HostOnline: Story = {};

export const HostOffline: Story = { args: { hostOnline: false } };

export const NeedsMe: Story = {
	args: { needsMe: { count: 3, active: false, onPress: action("needs me") } },
};

/** Needs me is on: the sort chip steps aside. */
export const NeedsMeActive: Story = {
	args: { needsMe: { count: 3, active: true, onPress: action("needs me") } },
};

export const NothingNeedsMe: Story = {
	args: { needsMe: { count: 0, active: false, onPress: action("needs me") } },
};

export const LongHostName: Story = {
	args: { label: "build-server-04.eu-central.internal.example.com" },
};
