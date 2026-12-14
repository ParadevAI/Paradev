import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { TerminalRowData } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { SessionList } from "./SessionList";

const CREATED_AT = 1_780_412_400_000;
const WORKSPACE_ID = "b3e1f0a2-7c4d-4a8e-9f61-0d2c5b7e8a93";

function session(
	terminalId: string,
	title: string,
	overrides: Partial<TerminalRowData> = {},
): TerminalRowData {
	return {
		kind: "terminal",
		terminalId,
		workspaceId: WORKSPACE_ID,
		title,
		customTitle: null,
		ts: CREATED_AT,
		createdAt: CREATED_AT,
		lastEventAt: null,
		agentId: "claude",
		definitionId: "claude",
		attention: null,
		...overrides,
	};
}

const ROWS = [
	session("term-1", "Hide archived workspaces", { attention: "working" }),
	session("term-2", "Review the migration", {
		agentId: "codex",
		definitionId: "codex",
		attention: "permission",
	}),
	session("term-3", "Fix the mobile typecheck", { attention: "review" }),
	session("term-4", "Flaky host-service test", {
		agentId: "gemini",
		definitionId: "gemini",
		attention: "failed",
	}),
	session("term-5", "zsh", { agentId: null, definitionId: null }),
];

const meta = {
	title: "workspace/SessionList",
	component: SessionList,
	parameters: { fullBleed: true, ownsScroll: true },
	decorators: [
		(Story) => (
			<View className="h-[420px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		rows: ROWS,
		activeTerminalId: "term-1",
		onSelect: action("select"),
		onReorder: action("reorder"),
		onClose: action("close"),
	},
} satisfies Meta<typeof SessionList>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Every attention dot, an agent per row and a plain shell. */
export const Default: Story = {};

export const Empty: Story = { args: { rows: [], activeTerminalId: null } };

export const LongTitle: Story = {
	args: {
		rows: [
			session(
				"term-1",
				"Move every cloud workspace status write into one transaction so wake and archive cannot race",
				{ attention: "working" },
			),
			session("term-2", "zsh", { agentId: null, definitionId: null }),
		],
	},
};
