import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ExternalLinkIcon,
	FolderSearchIcon,
	PlugIcon,
	TerminalIcon,
} from "lucide-react";
import { expect, userEvent, within } from "storybook/test";
import { ToolCallRow } from "./tool-call-row";

const TEST_OUTPUT = `bun test v1.3.4

packages/shared/src/retry/retry.test.ts:
✓ backoffDelay doubles per attempt
✓ backoffDelay caps at 30 s
✓ withRetry returns the first success

 3 pass
 0 fail
Ran 3 tests across 1 file. [82.00ms]`;

function Output({ children }: { children: string }) {
	return (
		<pre className="whitespace-pre-wrap px-2.5 py-2 font-mono text-xs text-foreground">
			{children}
		</pre>
	);
}

const meta = {
	title: "AI Elements/ToolCallRow",
	component: ToolCallRow,
	args: {
		icon: TerminalIcon,
		title: "Bash",
		description: "bun test packages/shared/src/retry",
		children: <Output>{TEST_OUTPUT}</Output>,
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
} satisfies Meta<typeof ToolCallRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const Expanded: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button", { name: /Bash/ });
		await userEvent.click(trigger);
		await expect(trigger).toHaveAttribute("aria-expanded", "true");
		await expect(await canvas.findByText(/3 pass/)).toBeVisible();
	},
};

export const Pending: Story = {
	args: { isPending: true, children: undefined },
};

export const NoDetails: Story = {
	args: {
		icon: FolderSearchIcon,
		title: "Glob",
		description: "packages/ui/src/**/*.stories.tsx",
		children: undefined,
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("button")).toBeDisabled();
	},
};

export const ErrorWithDescription: Story = {
	args: {
		isError: true,
		description: "bun run typecheck",
		children: (
			<Output>
				{
					"src/retry/retry.ts(14,3): error TS2322: Type 'unknown' is not assignable to type 'Error'.\nerror: script \"typecheck\" exited with code 2"
				}
			</Output>
		),
	},
};

export const ErrorWithoutDescription: Story = {
	args: { isError: true, description: undefined, children: undefined },
};

export const NotConfigured: Story = {
	args: {
		icon: PlugIcon,
		title: "linear_create_issue",
		description: "Flaky story test in CI",
		isNotConfigured: true,
		children: undefined,
	},
};

export const CustomStatusAndHeaderExtra: Story = {
	args: {
		statusNode: <span className="text-xs">exit 0 · 1.2s</span>,
		headerExtra: (
			<button
				aria-label="Open in terminal"
				className="ml-1 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
				type="button"
			>
				<ExternalLinkIcon className="h-3 w-3" />
			</button>
		),
	},
};

export const LongDescription: Story = {
	args: {
		description:
			"cd apps/storybook && bunx vitest run --project=storybook ai-elements/queue ai-elements/reasoning ai-elements/show-code ai-elements/tool-call-row --reporter=verbose",
	},
};
