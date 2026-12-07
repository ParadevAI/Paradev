import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { TimelineRow } from "./TimelineRow";

const LATEST_COMMIT = {
	message: "fix(api): skip archived workspaces in the list query",
	author: "Kiet Ho",
	time: "2h",
};

const COMMITS = [
	LATEST_COMMIT,
	{
		message: "test(api): cover the archived filter",
		author: "Avi Peltz",
		time: "5h",
	},
	{
		message:
			"refactor(mobile): read cloud workspace rows through one hook so the home list and the workspace screen agree",
		author: "Kiet Ho",
		time: "1d",
	},
];

function CommitContent({
	message,
	author,
	time,
}: {
	message: string;
	author: string;
	time: string;
}) {
	return (
		<>
			<View className="flex-1">
				<Text className="text-[15px]" numberOfLines={3}>
					{message}
				</Text>
				<Text className="text-muted-foreground mt-1 text-[13px]">{author}</Text>
			</View>
			<Text className="text-muted-foreground pt-0.5 text-[13px]">{time}</Text>
		</>
	);
}

const meta = {
	title: "workspace/TimelineRow",
	component: TimelineRow,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		first: true,
		last: true,
		children: <CommitContent {...LATEST_COMMIT} />,
	},
} satisfies Meta<typeof TimelineRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** One commit: no rail above or below the dot. */
export const Single: Story = {};

/** Rails join between rows and stop at the first and last dot. */
export const Timeline: Story = {
	render: () => (
		<View>
			{COMMITS.map((commit, index) => (
				<TimelineRow
					first={index === 0}
					key={commit.message}
					last={index === COMMITS.length - 1}
				>
					<CommitContent {...commit} />
				</TimelineRow>
			))}
		</View>
	),
};
