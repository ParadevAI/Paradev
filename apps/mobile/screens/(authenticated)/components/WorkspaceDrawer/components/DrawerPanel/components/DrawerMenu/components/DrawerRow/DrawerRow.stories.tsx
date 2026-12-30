import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import type { DrawerWorkspace } from "../../DrawerMenu.types";
import { DrawerRow } from "./DrawerRow";

const WORKSPACE: DrawerWorkspace = {
	id: "ws_login",
	name: "Fix login redirect loop",
	detail: "paradev · Kiet's MacBook Pro",
	avatar: { name: "paradev", iconUrl: null },
	attention: null,
	creating: false,
	lastActiveAt: Date.now() - 3 * 60 * 60_000,
	unreachable: false,
	pinned: false,
};

const meta = {
	title: "shared/DrawerRow",
	component: DrawerRow,
	parameters: { fullBleed: true },
	args: { workspace: WORKSPACE, active: false, onPress: action("press") },
} satisfies Meta<typeof DrawerRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Active: Story = { args: { active: true } };

export const NeedsPermission: Story = {
	args: { workspace: { ...WORKSPACE, attention: "permission" } },
};

export const ReadyForReview: Story = {
	args: { workspace: { ...WORKSPACE, attention: "review" } },
};

export const Working: Story = {
	args: { workspace: { ...WORKSPACE, attention: "working" } },
};

export const Creating: Story = {
	args: { workspace: { ...WORKSPACE, creating: true } },
};

export const Unreachable: Story = {
	args: { workspace: { ...WORKSPACE, unreachable: true } },
};

export const LongName: Story = {
	args: {
		workspace: {
			...WORKSPACE,
			name: "Triage the support inbox and label every open thread",
			attention: "review",
		},
	},
};
