import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { LOGO_IMAGE } from "@/.rnstorybook/fixtures/images";
import { SessionTabPill } from "./SessionTabPill";

const meta = {
	title: "modules/SessionTabPill",
	component: SessionTabPill,
	args: {
		tab: { id: "s1", label: "Fix relay reconnect" },
		closeLabel: "Close session",
		onSelect: action("select"),
		onClose: action("close"),
		onLongPress: action("long press"),
	},
} satisfies Meta<typeof SessionTabPill>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Only the selected tab can close. */
export const Selected: Story = {
	args: { tab: { id: "s1", label: "Fix relay reconnect", selected: true } },
};

export const WithMark: Story = {
	args: { tab: { id: "s1", label: "Upgrade Expo", iconUri: LOGO_IMAGE } },
};

export const NeedsPermission: Story = {
	args: { tab: { id: "s1", label: "Upgrade Expo", attention: "permission" } },
};

export const LongLabel: Story = {
	args: {
		tab: {
			id: "s1",
			label: "Investigate host-service memory growth on Linux",
			selected: true,
			attention: "working",
		},
	},
};
