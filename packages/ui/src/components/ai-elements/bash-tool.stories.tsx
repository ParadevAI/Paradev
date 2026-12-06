import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { BashTool } from "./bash-tool";

const TEST_OUTPUT = `bun test v1.3.2

src/components/ai-elements/code-block.test.tsx:
(pass) highlightCode > falls back to plain text for an unknown language [12.41ms]
(pass) highlightCode > adds line numbers from the start line [8.03ms]

 2 pass
 0 fail
 6 expect() calls
Ran 2 tests across 1 file. [412.00ms]`;

const meta = {
	title: "AI Elements/BashTool",
	component: BashTool,
	args: {
		command: "bun test src/components/ai-elements/code-block.test.tsx",
		state: "output-available",
		exitCode: 0,
		stdout: TEST_OUTPUT,
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof BashTool>;

export default meta;
type Story = StoryObj<typeof meta>;

const expand: Story["play"] = async ({ canvasElement }) => {
	const trigger = within(canvasElement).getByRole("button");
	await userEvent.click(trigger);
	await expect(trigger).toHaveAttribute("aria-expanded", "true");
	trigger.blur();
};

export const Success: Story = {};

export const InputStreaming: Story = {
	args: {
		command: undefined,
		state: "input-streaming",
		exitCode: undefined,
		stdout: undefined,
	},
};

export const Running: Story = {
	args: {
		command: "bun run typecheck",
		state: "input-available",
		exitCode: undefined,
		stdout: undefined,
	},
};

export const Expanded: Story = {
	play: expand,
};

export const Failed: Story = {
	args: {
		command: "bun run typecheck",
		exitCode: 2,
		state: "output-error",
		stdout: "$ tsc --noEmit",
		stderr:
			"src/components/ai-elements/plan.tsx(48,3): error TS2322: Type 'number' is not assignable to type 'string'.\nerror: script \"typecheck\" exited with code 2",
	},
	play: expand,
};

export const ErrorWithoutExitCode: Story = {
	args: {
		command: "bun run dev",
		exitCode: undefined,
		state: "output-error",
		stdout: undefined,
		stderr: "Command timed out after 120000 ms",
	},
	play: async (context) => {
		await expect(
			context.canvasElement.querySelector("svg.text-red-500"),
		).not.toBeNull();
		await expand(context);
		await expect(
			within(context.canvasElement).getByText(
				"Command timed out after 120000 ms",
			),
		).toHaveClass("text-rose-500");
	},
};

export const WarningOnStderr: Story = {
	args: {
		command: "git push origin storybook-setup-proposal",
		stdout: undefined,
		stderr:
			"remote: Resolving deltas: 100% (14/14), completed with 9 local objects.\nTo github.com:acme/webapp.git\n   9e9e47c91d..4b1d0e77a2  storybook-setup-proposal -> storybook-setup-proposal",
	},
	play: expand,
};

export const LongPipeline: Story = {
	args: {
		command:
			"git fetch origin main && git diff --name-only origin/main...HEAD \\\n  | grep '\\.stories\\.tsx$' \\\n  | sort \\\n  | xargs bunx vitest run --project=storybook",
		stdout:
			" Test Files  17 passed (17)\n      Tests  84 passed (84)\n   Duration  9.84s",
	},
	play: expand,
};
