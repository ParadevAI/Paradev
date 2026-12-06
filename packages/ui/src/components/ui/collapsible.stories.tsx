import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronsUpDownIcon } from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "./collapsible";

const CHANGED_FILES = [
	"apps/web/src/middleware.ts",
	"apps/web/src/app/login/page.tsx",
	"packages/auth/src/session.ts",
	"packages/auth/src/session.test.ts",
];

const meta = {
	title: "UI/Collapsible",
	component: Collapsible,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<div className="w-96">
					<Story />
				</div>
			</div>
		),
	],
	args: { onOpenChange: fn() },
	render: (args) => (
		<Collapsible {...args} className="flex flex-col gap-2">
			<div className="flex items-center justify-between gap-4">
				<h4 className="text-sm font-medium">
					{CHANGED_FILES.length} files changed
				</h4>
				<CollapsibleTrigger asChild>
					<Button variant="ghost" size="icon-sm" aria-label="Show all files">
						<ChevronsUpDownIcon />
					</Button>
				</CollapsibleTrigger>
			</div>
			<div className="rounded-md border px-3 py-2 font-mono text-xs">
				{CHANGED_FILES[0]}
			</div>
			<CollapsibleContent className="flex flex-col gap-2">
				{CHANGED_FILES.slice(1).map((file) => (
					<div
						key={file}
						className="rounded-md border px-3 py-2 font-mono text-xs"
					>
						{file}
					</div>
				))}
			</CollapsibleContent>
		</Collapsible>
	),
} satisfies Meta<typeof Collapsible>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = { args: { defaultOpen: true } };

export const Disabled: Story = {
	args: { disabled: true },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("button")).toBeDisabled();
	},
};

export const OpenedByClick: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button"));
		await waitFor(() =>
			expect(canvas.getByText("packages/auth/src/session.ts")).toBeVisible(),
		);
		await expect(args.onOpenChange).toHaveBeenCalledWith(true);
	},
};
