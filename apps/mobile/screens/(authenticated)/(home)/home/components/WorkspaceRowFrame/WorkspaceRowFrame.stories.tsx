import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { UserAvatar } from "@/screens/(authenticated)/settings/components/UserAvatar";
import { PULL_REQUEST_STATUS } from "@/screens/(authenticated)/workspace/[id]/utils/pullRequest";
import { CloudStateGlyph } from "../CloudWorkspaceRow/components/CloudStateGlyph";
import { ProjectSectionHeader } from "../ProjectSectionHeader";
import { WorkspaceStatus } from "../WorkspaceStatus";
import { WorkspaceRowFrame } from "./WorkspaceRowFrame";

const meta = {
	title: "home/WorkspaceRowFrame",
	component: WorkspaceRowFrame,
	parameters: { fullBleed: true },
	args: {
		name: "Fix login redirect loop",
		status: (
			<WorkspaceStatus
				attention={null}
				creating={false}
				lastActiveAt={Date.now() - 3 * 60 * 60_000}
			/>
		),
		onPress: action("open workspace"),
		accessibilityLabel: "Fix login redirect loop",
		phLabel: "workspace-row",
	},
} satisfies Meta<typeof WorkspaceRowFrame>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Working: Story = {
	args: {
		status: <WorkspaceStatus attention="working" creating={false} />,
	},
};

export const NeedsInput: Story = {
	args: {
		status: <WorkspaceStatus attention="permission" creating={false} />,
	},
};

export const OpenPullRequest: Story = {
	args: {
		pullRequest: {
			icon: PULL_REQUEST_STATUS.open.icon,
			ink: PULL_REQUEST_STATUS.open.ink,
			label: "Pull request #4182",
			onPress: action("open pull request"),
		},
		status: <WorkspaceStatus attention="review" creating={false} />,
	},
};

/** A row in Pinned, with no project header above it: the project's avatar leads. */
export const OutsideProject: Story = {
	args: { avatar: { name: "paradev", iconUrl: null } },
};

export const CloudAwake: Story = {
	args: { badge: <CloudStateGlyph state="awake" /> },
};

export const CloudAsleep: Story = {
	args: { badge: <CloudStateGlyph state="asleep" /> },
};

export const CloudWaking: Story = {
	args: { badge: <CloudStateGlyph state="waking" /> },
};

/** A Cloud row someone else created: their avatar follows the name. */
export const CreatedBySomeoneElse: Story = {
	args: {
		name: "Add retry to webhook delivery",
		accessibilityLabel: "Add retry to webhook delivery",
		badge: (
			<>
				<UserAvatar
					name="Maria Chen"
					image={null}
					className="size-[18px]"
					textClassName="text-[7px]"
				/>
				<CloudStateGlyph state="awake" />
			</>
		),
	},
};

export const Archived: Story = {
	args: {
		name: "Migrate billing to Autumn",
		accessibilityLabel: "Migrate billing to Autumn",
		nameMuted: true,
		status: null,
	},
};

/** A row inside a coloured group: indented, with its piece of the bar. */
export const InGroup: Story = {
	args: {
		grouped: true,
		bar: { color: "#3b82f6", joinTop: false, joinBottom: false },
	},
};

/** The row lifted as a context-menu preview: its own rounded surface. */
export const Card: Story = {
	args: { card: true },
	render: (args) => (
		<View className="bg-secondary p-4">
			<WorkspaceRowFrame {...args} />
		</View>
	),
};

export const LongName: Story = {
	args: {
		name: "Move the relay reconnect logic out of the terminal pane and into the host-service client",
		accessibilityLabel:
			"Move the relay reconnect logic out of the terminal pane and into the host-service client",
	},
};

/** Rows in a list. */
export const List: Story = {
	render: (args) => (
		<View>
			<WorkspaceRowFrame {...args} />
			<WorkspaceRowFrame
				{...args}
				name="Speed up the diff viewer"
				accessibilityLabel="Speed up the diff viewer"
				status={<WorkspaceStatus attention="working" creating={false} />}
			/>
			<WorkspaceRowFrame
				{...args}
				name="Bump Expo to SDK 56"
				accessibilityLabel="Bump Expo to SDK 56"
			/>
		</View>
	),
};

/** Rows as Home lists them, under their project header. */
export const UnderAProject: Story = {
	render: (args) => (
		<View>
			<ProjectSectionHeader
				name="paradev"
				count={4}
				collapsed={false}
				onToggle={action("toggle")}
			/>
			<WorkspaceRowFrame
				{...args}
				name="Fix login redirect loop"
				status={<WorkspaceStatus attention="permission" creating={false} />}
			/>
			<WorkspaceRowFrame
				{...args}
				name="Speed up the diff viewer"
				badge={<CloudStateGlyph state="awake" />}
				status={<WorkspaceStatus attention="working" creating={false} />}
			/>
			<WorkspaceRowFrame
				{...args}
				name="Bump Expo to SDK 56"
				pullRequest={{
					icon: PULL_REQUEST_STATUS.open.icon,
					ink: PULL_REQUEST_STATUS.open.ink,
					label: "Pull request #4182",
					onPress: action("open pull request"),
				}}
				status={<WorkspaceStatus attention="review" creating={false} />}
			/>
			<WorkspaceRowFrame
				{...args}
				name="Add retry to webhook delivery"
				badge={<CloudStateGlyph state="asleep" />}
				status={
					<WorkspaceStatus
						attention={null}
						creating={false}
						lastActiveAt={Date.now() - 26 * 60 * 60_000}
					/>
				}
			/>
		</View>
	),
};
