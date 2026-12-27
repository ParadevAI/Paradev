import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	Tool,
	ToolContent,
	type ToolDisplayState,
	ToolHeader,
	ToolInput,
	ToolOutput,
} from "./tool";

const INPUT = {
	pattern: "parseWorktreeList",
	path: "packages",
	glob: "*.ts",
};

const OUTPUT = `packages/shared/src/git/parse-worktree-list.ts:12
packages/host-service/src/git/worktrees.ts:48
packages/host-service/src/git/worktrees.test.ts:9`;

type ToolStoryProps = {
	state: ToolDisplayState;
	open?: boolean;
	title?: string;
	type?: string;
	input?: unknown;
	output?: unknown;
	errorText?: string;
	outputLabel?: string;
};

function ToolStory({
	state,
	open = true,
	title,
	type,
	input = INPUT,
	output,
	errorText,
	outputLabel,
}: ToolStoryProps) {
	return (
		<Tool defaultOpen={open}>
			<ToolHeader
				open={open}
				state={state}
				title={title ?? (type ? undefined : "search_files")}
				type={type}
			/>
			<ToolContent>
				<div className="space-y-3 p-2">
					<ToolInput input={input} />
					<ToolOutput
						errorText={errorText}
						label={outputLabel}
						output={output}
					/>
				</div>
			</ToolContent>
		</Tool>
	);
}

const meta = {
	title: "AI Elements/Tool",
	component: ToolStory,
	args: { state: "output-available", output: OUTPUT },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ToolStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Completed: Story = {};

export const Collapsed: Story = { args: { open: false } };

export const InputStreaming: Story = {
	args: {
		state: "input-streaming",
		input: '{"pattern": "parseWorktr',
		output: undefined,
	},
};

export const Running: Story = {
	args: { state: "input-available", output: undefined },
};

export const ApprovalRequested: Story = {
	args: {
		state: "approval-requested",
		title: "run_command",
		input: { command: "git push --force-with-lease origin retry-backoff" },
		output: undefined,
	},
};

export const ApprovalResponded: Story = {
	args: {
		state: "approval-responded",
		title: "run_command",
		input: { command: "git push --force-with-lease origin retry-backoff" },
		output: undefined,
	},
};

export const Denied: Story = {
	args: {
		state: "output-denied",
		title: "run_command",
		input: { command: "git push --force-with-lease origin retry-backoff" },
		output: "The user denied this command.",
		outputLabel: "Denied",
	},
};

export const Failed: Story = {
	args: {
		state: "output-error",
		output: undefined,
		errorText:
			"rg: packages/legacy: No such file or directory (os error 2)\nProcess exited with code 2",
	},
};

export const JsonOutputAndTypeName: Story = {
	args: {
		title: undefined,
		type: "tool-list_workspaces",
		input: '{"projectId":"proj_8f2c41","includeArchived":false}',
		output: {
			workspaces: [
				{ id: "ws_2c0494a6", branch: "storybook-setup", status: "running" },
				{ id: "ws_7b1e09d3", branch: "retry-backoff", status: "asleep" },
			],
		},
	},
};
