import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ReadFileTool } from "./read-file-tool";

const SHORT_FILE = `import { cn } from "../../lib/utils";

type ToolInterruptedProps = {
	toolName: string;
	subtitle?: string;
	className?: string;
};

export const ToolInterrupted = ({ toolName, subtitle }: ToolInterruptedProps) => (
	<div className={cn("flex items-center gap-1.5 rounded-md py-0.5")}>
		<span>{toolName} interrupted</span>
		{subtitle && <span>{subtitle}</span>}
	</div>
);`;

const LONG_FILE = Array.from({ length: 48 }, (_, index) => {
	const port = 3000 + index;
	return `export const SERVICE_${index}_URL = "http://localhost:${port}/health";`;
}).join("\n");

const meta = {
	title: "AI Elements/ReadFileTool",
	component: ReadFileTool,
	args: {
		filename: "packages/ui/src/components/ai-elements/tool-interrupted.tsx",
		content: SHORT_FILE,
		lineRange: "1–15",
		language: "tsx",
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
} satisfies Meta<typeof ReadFileTool>;

export default meta;
type Story = StoryObj<typeof meta>;

const expand: Story["play"] = async ({ canvasElement }) => {
	const canvas = within(canvasElement);
	const trigger = canvas.getByRole("button", { name: /Read/ });
	await userEvent.click(trigger);
	trigger.blur();
	await expect(
		await canvas.findByRole("button", { name: "Copy" }),
	).toBeVisible();
};

export const Collapsed: Story = {};

export const Expanded: Story = { play: expand };

export const Pending: Story = {
	args: { isPending: true, content: "", lineRange: undefined },
};

export const ErrorResult: Story = {
	args: {
		isError: true,
		filename: "apps/desktop/src/main/missing-module.ts",
		content:
			"ENOENT: no such file or directory, open 'apps/desktop/src/main/missing-module.ts'",
		lineRange: undefined,
		language: undefined,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /Read/ }));
		await expect(await canvas.findByText(/^ENOENT: no such file/)).toHaveClass(
			"text-destructive",
		);
	},
};

export const OpensInPane: Story = {
	args: { onOpenInPane: fn() },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", {
				name: `Open ${args.filename} in file pane`,
			}),
		);
		await expect(args.onOpenInPane).toHaveBeenCalledTimes(1);
		await expect(canvas.queryByRole("button", { name: "Copy" })).toBeNull();
	},
};

export const LongFileExpanded: Story = {
	args: {
		filename: "packages/shared/src/constants/service-urls.ts",
		content: LONG_FILE,
		lineRange: "1–48",
		language: "typescript",
	},
	play: async (context) => {
		await expand(context);
		await expect(
			within(context.canvasElement).getByRole("button", { name: "Show more" }),
		).toBeVisible();
	},
};
