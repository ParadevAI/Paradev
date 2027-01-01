import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { LOGO_IMAGE } from "@/.rnstorybook/fixtures/images";
import { DrawerMenu } from "./DrawerMenu";
import type { DrawerWorkspace } from "./DrawerMenu.types";

function workspace(
	id: string,
	name: string,
	project: string,
	extra: Partial<DrawerWorkspace> = {},
): DrawerWorkspace {
	return {
		id,
		name,
		detail: `${project} · Kiet's MacBook Pro`,
		avatar: { name: project, iconUrl: null },
		attention: null,
		creating: false,
		lastActiveAt: null,
		unreachable: false,
		pinned: false,
		...extra,
	};
}

const WORKSPACES = [
	workspace("ws_review", "Review the billing migration", "paradev", {
		pinned: true,
		attention: "review",
	}),
	workspace("ws_login", "Fix login redirect loop", "paradev"),
	workspace("ws_drawer", "Mobile workspace drawer", "paradev", {
		attention: "working",
	}),
	workspace(
		"ws_triage",
		"Triage the support inbox and label every open thread",
		"support",
		{ attention: "permission" },
	),
	workspace("ws_offline", "Upgrade the relay", "infra", { unreachable: true }),
	workspace("ws_new", "Draft the launch post", "marketing", { creating: true }),
];

const meta = {
	title: "shared/DrawerMenu",
	component: DrawerMenu,
	parameters: { fullBleed: true, ownsScroll: true },
	decorators: [
		(Story) => (
			<View className="w-80 flex-1">
				<Story />
			</View>
		),
	],
	args: {
		workspaces: WORKSPACES,
		answer: "answered",
		onRetry: action("retry"),
		activeWorkspaceId: "ws_drawer",
		organization: { name: "Acme", logo: LOGO_IMAGE },
		onOpenWorkspace: action("openWorkspace"),
		onHome: action("home"),
		onSearch: action("search"),
		onNewWorkspace: action("newWorkspace"),
		onSettings: action("settings"),
	},
} satisfies Meta<typeof DrawerMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NothingPinned: Story = {
	args: {
		workspaces: WORKSPACES.map((row) => ({ ...row, pinned: false })),
	},
};

export const Loading: Story = {
	args: { workspaces: [], answer: "loading", organization: null },
};

export const Failed: Story = {
	args: { workspaces: [], answer: "failed" },
};

export const FailedWithRows: Story = {
	args: { answer: "failed" },
};

export const Empty: Story = {
	args: {
		workspaces: [],
		organization: { name: "A very long organization name that truncates" },
	},
};
