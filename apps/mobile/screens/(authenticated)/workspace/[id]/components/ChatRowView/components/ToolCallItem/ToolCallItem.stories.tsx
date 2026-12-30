import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import {
	EDIT_ROUTER,
	READ_ROUTER,
	RUN_TESTS_RUNNING,
	SEARCH_CALLERS,
	TYPECHECK_FAILED,
	toolCall,
} from "../../fixtures";
import { ToolCallItem } from "./ToolCallItem";

const meta = {
	title: "workspace/ToolCallItem",
	component: ToolCallItem,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: { item: READ_ROUTER },
} satisfies Meta<typeof ToolCallItem>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Tap the row to open the file text. */
export const Read: Story = {};

export const Search: Story = { args: { item: SEARCH_CALLERS } };

/** A diff shows the path and the new text. */
export const Edit: Story = { args: { item: EDIT_ROUTER } };

/** Spinner while the command runs. */
export const Running: Story = { args: { item: RUN_TESTS_RUNNING } };

export const Failed: Story = { args: { item: TYPECHECK_FAILED } };

/** The person said no to the approval. */
export const Declined: Story = {
	args: {
		item: toolCall("tool-declined", {
			title: "rm -rf dist",
			toolKind: "execute",
			status: "declined",
		}),
	},
};

/** The turn stopped while the command ran. */
export const Canceled: Story = {
	args: {
		item: toolCall("tool-canceled", {
			title: "bun test --watch",
			toolKind: "execute",
			status: "canceled",
		}),
	},
};

/** No title: the tool name stands in, and there is nothing to open. */
export const NoTitleNoOutput: Story = {
	args: {
		item: toolCall("tool-fetch", {
			title: "",
			toolKind: "fetch",
			toolName: "WebFetch",
		}),
	},
};

/** An MCP call from a known plugin: its brand mark and the bare tool name. */
export const McpPlugin: Story = {
	args: {
		item: toolCall("tool-mcp-linear", {
			title: "mcp__linear__get_issue",
			toolKind: "other",
			toolName: "mcp__linear__get_issue",
			mcpServer: { name: "linear", tool: "get_issue" },
		}),
	},
};

/** An MCP server with no brand mark keeps the generic icon and names the server. */
export const McpUnknownServer: Story = {
	args: {
		item: toolCall("tool-mcp-internal", {
			title: "mcp__acme-tools__lookup_order",
			toolKind: "other",
			toolName: "mcp__acme-tools__lookup_order",
			mcpServer: { name: "acme-tools", tool: "lookup_order" },
		}),
	},
};

/** The status label shares the line with a title that does not fit. */
export const FailedLongTitle: Story = {
	args: {
		item: {
			...TYPECHECK_FAILED,
			title:
				"bun test packages/trpc/src/router/workspace/workspace.test.ts --timeout 5000",
		},
	},
};

/** The kinds the other stories do not show: delete, move and think. */
export const OtherKinds: Story = {
	render: () => (
		<View>
			<ToolCallItem
				item={toolCall("tool-delete", {
					title: "Delete packages/trpc/src/router/workspace/legacy.ts",
					toolKind: "delete",
				})}
			/>
			<ToolCallItem
				item={toolCall("tool-move", {
					title: "Move listWorkspaces.ts to utils/",
					toolKind: "move",
				})}
			/>
			<ToolCallItem
				item={toolCall("tool-think", {
					title: "Plan the migration",
					toolKind: "think",
				})}
			/>
		</View>
	),
};
