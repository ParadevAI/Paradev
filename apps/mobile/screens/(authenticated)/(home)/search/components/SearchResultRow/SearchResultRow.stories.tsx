import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { SearchResultRow } from "./SearchResultRow";

const CREATED_AT = new Date("2026-11-28T09:14:00Z");

function workspace(
	id: string,
	name: string,
	branch: string,
): HostWorkspaceItem {
	return {
		id,
		organizationId: "org_acme",
		projectId: "proj_superset",
		hostId: "host_kiet_mbp",
		name,
		branch,
		type: "worktree",
		createdByUserId: "user_kiet",
		taskId: null,
		createdAt: CREATED_AT,
		updatedAt: CREATED_AT,
		tags: [],
		worktreePath: `/Users/kiet/.paradev/worktrees/superset/${branch}`,
		worktreeExists: true,
		projectName: "superset",
		lastActivityAt: CREATED_AT.getTime(),
		archivedAt: null,
		archiveReason: null,
		hostReachable: true,
	} as HostWorkspaceItem;
}

const LOGIN = workspace(
	"ws_login",
	"Fix login redirect loop",
	"kiet/fix-login-redirect",
);

const meta = {
	title: "home/SearchResultRow",
	component: SearchResultRow,
	parameters: { fullBleed: true },
	args: {
		workspace: LOGIN,
		placeName: "Kiet's MacBook Pro",
		projectName: "superset",
		attention: null,
		creating: false,
		unreachable: false,
		onOpen: action("open"),
	},
} satisfies Meta<typeof SearchResultRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoProject: Story = { args: { projectName: null } };

export const Working: Story = { args: { attention: "working" } };

export const NeedsInput: Story = { args: { attention: "permission" } };

/** Its host is offline: dimmed and not tappable. */
export const Unreachable: Story = {
	args: { unreachable: true, placeName: "Office Mac mini" },
};

/** Matches across places. */
export const Results: Story = {
	render: (args) => (
		<View>
			<SearchResultRow {...args} />
			<SearchResultRow
				{...args}
				workspace={workspace(
					"ws_login_tests",
					"Add tests for login redirect",
					"satya/login-redirect-tests",
				)}
				placeName="Cloud"
				projectName="acme/web-dashboard"
				attention="review"
			/>
			<SearchResultRow
				{...args}
				workspace={workspace(
					"ws_login_copy",
					"Login page copy update",
					"maria/login-copy",
				)}
				placeName="Office Mac mini"
				unreachable
			/>
		</View>
	),
};

export const Creating: Story = {
	args: { creating: true, placeName: "Cloud" },
};

/** The place takes up to 40% of the row; the name takes the rest. */
export const LongNames: Story = {
	args: {
		workspace: workspace(
			"ws_long",
			"Move the relay reconnect logic into the host-service client",
			"kiet/relay-reconnect",
		),
		placeName: "build-server-04.eu-central.internal.example.com",
		projectName: "customer-onboarding-service",
	},
};
