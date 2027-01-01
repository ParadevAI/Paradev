import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { CommandBox } from "./CommandBox";

const DELETION = "rm -rf $dir/node_modules";

const SETUP = Array.from(
	{ length: 16 },
	(_, index) => `bun run --cwd packages/service-${index + 1} build`,
).join("\n");

const meta = {
	title: "workspace/CommandBox",
	component: CommandBox,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: { command: "bun run --cwd packages/db db:migrate" },
} satisfies Meta<typeof CommandBox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Past the height limit the command scrolls. */
export const Scrolls: Story = {
	args: {
		command: SETUP,
	},
};

/** The box opens at the deletion. */
export const DeletionBelowTheFold: Story = {
	args: {
		command: `${SETUP}\n${DELETION}\ngit status`,
		deletion: { start: SETUP.length + 1, text: DELETION },
	},
};

export const MarkedDeletion: Story = {
	args: {
		command: `cd apps && ${DELETION} && git status`,
		deletion: { start: 11, text: DELETION },
	},
};
