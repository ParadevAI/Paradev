import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { CommandBox } from "./CommandBox";

const MIGRATE = "bun run --cwd packages/db db:migrate";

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
	args: { command: MIGRATE, preview: MIGRATE },
} satisfies Meta<typeof CommandBox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The preview keeps both ends; copy takes the whole command. */
export const LongCommand: Story = {
	args: {
		command: `git fetch origin main && ${MIGRATE} && bun test && git push --force-with-lease origin HEAD`,
		preview: `git fetch origin main && ${MIGRATE} … --force-with-lease origin HEAD`,
	},
};
