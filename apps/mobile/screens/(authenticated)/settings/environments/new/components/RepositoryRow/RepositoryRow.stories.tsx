import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { RepositoryRow } from "./RepositoryRow";

const meta = {
	title: "settings/RepositoryRow",
	component: RepositoryRow,
	parameters: { fullBleed: true },
	args: {
		fullName: "acme/web",
		checked: false,
		mark: null,
		onToggle: action("toggle"),
		onMakePrimary: action("make primary"),
	},
	render: (args) => (
		<View className="px-6">
			<RepositoryRow {...args} />
		</View>
	),
} satisfies Meta<typeof RepositoryRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unpicked: Story = {};

export const OnlyPick: Story = { args: { checked: true } };

export const Primary: Story = { args: { checked: true, mark: "primary" } };

export const Secondary: Story = {
	args: { checked: true, mark: "makePrimary" },
};

export const LongName: Story = {
	args: {
		checked: true,
		mark: "makePrimary",
		fullName: "acme-international-holdings/customer-facing-web-application",
	},
};
