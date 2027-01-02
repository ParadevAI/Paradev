import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { MIGRATION_APPROVAL } from "../../../../fixtures";
import { CommandApproval } from "./CommandApproval";

const COMMAND = [
	"git fetch origin main",
	"bun install --frozen-lockfile",
	"bun run typecheck --filter=@superset/mobile",
	"rm -rf $WORK/$dir/node_modules",
	"git push --force-with-lease origin HEAD",
].join(" && ");

const meta = {
	title: "workspace/CommandApproval",
	component: CommandApproval,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		approval: { ...MIGRATION_APPROVAL, detail: undefined },
		command: "bun run --cwd packages/db db:migrate",
		unrestricted: false,
	},
} satisfies Meta<typeof CommandApproval>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongCommand: Story = { args: { command: COMMAND } };

/** The preview is the deletion; the agent's own warning waits behind Full command. */
export const Deletion: Story = {
	args: {
		approval: {
			...MIGRATION_APPROVAL,
			title: COMMAND,
			detail: undefined,
			reason:
				"Dangerous rm operation on possibly-empty variable path: $WORK/$dir/node_modules in `rm -rf $WORK/$dir/node_modules`",
		},
		command: COMMAND,
		unrestricted: true,
	},
};
