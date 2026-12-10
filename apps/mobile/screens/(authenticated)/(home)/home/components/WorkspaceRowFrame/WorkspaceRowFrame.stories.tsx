import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { Text } from "@/components/ui/text";
import { UserAvatar } from "@/screens/(authenticated)/settings/components/UserAvatar";
import { PULL_REQUEST_STATUS } from "@/screens/(authenticated)/workspace/[id]/utils/pullRequest";
import type { RowDetailPart } from "../RowDetailLine";
import { WorkspaceLead } from "../WorkspaceLead";
import { WorkspaceRowFrame } from "./WorkspaceRowFrame";

const IDLE_LEAD = (
	<WorkspaceLead attention={null} creating={false} failed={false} />
);

const BRANCH: RowDetailPart = {
	key: "branch",
	text: "kiet/fix-login-redirect",
	ink: null,
};

const DIFF: RowDetailPart = { key: "diff", text: "+42 −7", ink: null };

const meta = {
	title: "home/WorkspaceRowFrame",
	component: WorkspaceRowFrame,
	parameters: { fullBleed: true },
	args: {
		lead: IDLE_LEAD,
		name: "Fix login redirect loop",
		detailParts: [DIFF, BRANCH],
		onPress: action("open workspace"),
		accessibilityLabel: "Fix login redirect loop",
		phLabel: "workspace-row",
	},
} satisfies Meta<typeof WorkspaceRowFrame>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoChanges: Story = {
	args: {
		name: "kiet/fix-login-redirect",
		accessibilityLabel: "kiet/fix-login-redirect",
		detailParts: [{ key: "empty", text: "No changes", ink: null }],
	},
};

export const Working: Story = {
	args: {
		lead: <WorkspaceLead attention="working" creating={false} failed={false} />,
		detailParts: [{ key: "state", text: "Working", ink: null }, DIFF, BRANCH],
	},
};

export const NeedsInput: Story = {
	args: {
		lead: (
			<WorkspaceLead attention="permission" creating={false} failed={false} />
		),
		detailParts: [
			{ key: "state", text: "Needs input", ink: null },
			DIFF,
			BRANCH,
		],
	},
};

export const OpenPullRequest: Story = {
	args: {
		lead: (
			<WorkspaceLead
				attention={null}
				creating={false}
				failed={false}
				pullRequest={{
					icon: PULL_REQUEST_STATUS.open.icon,
					ink: PULL_REQUEST_STATUS.open.ink,
					label: "Pull request #4182",
					onPress: action("open pull request"),
				}}
			/>
		),
		detailParts: [
			{ key: "state", text: "Open", ink: PULL_REQUEST_STATUS.open.ink },
			DIFF,
			BRANCH,
		],
	},
};

/** A Cloud row someone else created: their avatar trails the row. */
export const CreatedBySomeoneElse: Story = {
	args: {
		name: "Add retry to webhook delivery",
		accessibilityLabel: "Add retry to webhook delivery",
		detailParts: [{ key: "branch", text: "maria/webhook-retry", ink: null }],
		trailing: (
			<UserAvatar
				name="Maria Chen"
				image={null}
				className="size-[18px]"
				textClassName="text-[7px]"
			/>
		),
	},
};

export const Archived: Story = {
	args: {
		name: "Migrate billing to Autumn",
		accessibilityLabel: "Migrate billing to Autumn",
		nameMuted: true,
		detailParts: [{ key: "branch", text: "kiet/autumn-billing", ink: null }],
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
		detailParts: [
			DIFF,
			{
				key: "branch",
				text: "kiet/move-relay-reconnect-logic-into-host-service-client",
				ink: null,
			},
		],
	},
};

/** Rows in a list, each with its hairline; the last has none. */
export const List: Story = {
	render: (args) => (
		<View>
			<WorkspaceRowFrame {...args} separator />
			<WorkspaceRowFrame
				{...args}
				name="Speed up the diff viewer"
				accessibilityLabel="Speed up the diff viewer"
				detailParts={[
					{ key: "diff", text: "+318 −120", ink: null },
					{ key: "branch", text: "satya/diff-viewer-perf", ink: null },
				]}
				separator
			/>
			<WorkspaceRowFrame
				{...args}
				name="Bump Expo to SDK 56"
				accessibilityLabel="Bump Expo to SDK 56"
				detailParts={[{ key: "branch", text: "deps/expo-56", ink: null }]}
			/>
		</View>
	),
};

const LONG = {
	name: "Move the relay reconnect logic out of the terminal pane and into the host-service client",
	accessibilityLabel: "Long",
	detailParts: [
		{ key: "state", text: "Needs input", ink: null },
		{ key: "diff", text: "+1,318 −420", ink: null },
		{
			key: "branch",
			text: "kiet/move-relay-reconnect-logic-into-host-service-client",
			ink: null,
		},
	] satisfies RowDetailPart[],
};

const WRAP_VARIANTS = [
	{
		label: "A  ·  line 1 truncates  ·  line 2 truncates",
		nameLines: 1,
		detailWrap: false,
	},
	{
		label: "B  ·  line 1 wraps (max 2)  ·  line 2 truncates",
		nameLines: 2,
		detailWrap: false,
	},
	{
		label: "C  ·  line 1 truncates  ·  line 2 wraps",
		nameLines: 1,
		detailWrap: true,
	},
	{
		label: "D  ·  line 1 wraps  ·  line 2 wraps",
		nameLines: 0,
		detailWrap: true,
	},
];

export const WrapMatrix: Story = {
	render: (args) => (
		<View>
			{WRAP_VARIANTS.map(({ label, nameLines, detailWrap }) => (
				<View key={label} className="mb-5">
					<Text className="text-primary px-5 pb-1 text-[12px] font-medium">
						{label}
					</Text>
					<WorkspaceRowFrame
						{...args}
						{...LONG}
						nameLines={nameLines}
						detailWrap={detailWrap}
						separator
					/>
					<WorkspaceRowFrame {...args} separator />
				</View>
			))}
		</View>
	),
};
