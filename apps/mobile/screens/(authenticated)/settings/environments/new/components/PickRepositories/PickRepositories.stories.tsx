import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { RepositorySource } from "../RepositorySource";
import { PickRepositories } from "./PickRepositories";

const repositories = [
	"acme/web",
	"acme/api",
	"acme/docs",
	"acme/mobile",
	"acme/infrastructure",
].map((fullName) => ({ id: fullName, fullName }));

const source = (
	count: number | null,
	onRefresh: (() => void) | null = action("refresh"),
) => (
	<RepositorySource
		count={count}
		isOpening={false}
		isRefreshing={false}
		onAddMore={action("add more")}
		onRefresh={onRefresh}
	/>
);

const meta = {
	title: "settings/PickRepositories",
	component: PickRepositories,
	parameters: { fullBleed: true, ownsScroll: true },
	args: {
		repositories,
		source: source(repositories.length),
		sync: "synced",
		isStarting: false,
		onRetry: action("retry"),
		onSetUp: action("set up"),
		onSave: action("save"),
	},
	render: (args) => (
		<View style={{ height: 640 }}>
			<PickRepositories {...args} />
		</View>
	),
} satisfies Meta<typeof PickRepositories>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoRepositories: Story = {
	args: { repositories: [], source: source(0) },
};

export const FirstSync: Story = {
	args: { repositories: [], source: source(null), sync: "loading" },
};

export const SyncFailed: Story = {
	args: { repositories: [], source: source(null, null), sync: "failed" },
};

export const Starting: Story = { args: { isStarting: true } };
