import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { FileCode } from "./FileCode";

const CONTENTS = `export async function listWorkspaces(
	userId: string,
	{ archived }: { archived: boolean },
) {
	return db.query.workspaces.findMany({
		where: archived ? isNotNull(deletedAt) : isNull(deletedAt),
	});
}
`;

const meta = {
	title: "workspace/FileCode",
	component: FileCode,
	parameters: { fullBleed: true },
	args: {
		path: "src/workspace.ts",
		contents: CONTENTS,
		line: undefined,
		onLineReady: action("line ready"),
	},
} satisfies Meta<typeof FileCode>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WholeFile: Story = {};

/** Opened from \`workspace.ts:6\` in a reply. */
export const CitedLine: Story = { args: { line: 6 } };
