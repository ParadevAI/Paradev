import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import { Input } from "./input";
import { Label } from "./label";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "./sheet";

type Side = "top" | "right" | "bottom" | "left";

const meta = {
	title: "UI/Sheet",
	component: Sheet,
	args: { onOpenChange: fn() },
	decorators: [
		(Story) => (
			<div className="h-screen bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

const sheetIsOpen: Story["play"] = async () => {
	await waitFor(() =>
		expect(within(document.body).getByRole("dialog")).toBeVisible(),
	);
};

const lastRowHasRoom: Story["play"] = async (context) => {
	await sheetIsOpen(context);
	const sheet = within(document.body).getByRole("dialog");
	const lastRow = within(sheet).getByText(
		"4 files, 42 additions and 7 deletions",
	);
	const gap =
		sheet.getBoundingClientRect().bottom -
		lastRow.getBoundingClientRect().bottom;
	await expect(gap).toBeGreaterThanOrEqual(16);
};

const detailsOn =
	(side: Side): Story["render"] =>
	(args) => (
		<Sheet {...args}>
			<SheetTrigger asChild>
				<Button variant="outline">Workspace details</Button>
			</SheetTrigger>
			<SheetContent side={side}>
				<SheetHeader>
					<SheetTitle>Fix terminal resize</SheetTitle>
					<SheetDescription>
						Cloud workspace on fix/terminal-resize, started by Claude Code.
					</SheetDescription>
				</SheetHeader>
				<dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 px-4 pb-4 text-sm">
					<dt className="text-muted-foreground">Project</dt>
					<dd>paradev</dd>
					<dt className="text-muted-foreground">Pull request</dt>
					<dd>#10556, 3 checks passed</dd>
					<dt className="text-muted-foreground">Changes</dt>
					<dd>4 files, 42 additions and 7 deletions</dd>
				</dl>
			</SheetContent>
		</Sheet>
	);

export const Right: Story = {
	args: { defaultOpen: true },
	render: detailsOn("right"),
	play: sheetIsOpen,
};

export const Left: Story = {
	args: { defaultOpen: true },
	render: detailsOn("left"),
	play: sheetIsOpen,
};

export const Top: Story = {
	args: { defaultOpen: true },
	render: detailsOn("top"),
	play: lastRowHasRoom,
};

export const Bottom: Story = {
	args: { defaultOpen: true },
	render: detailsOn("bottom"),
	play: lastRowHasRoom,
};

export const WithFormAndFooter: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Sheet {...args}>
			<SheetTrigger asChild>
				<Button variant="outline">New project</Button>
			</SheetTrigger>
			<SheetContent>
				<SheetHeader>
					<SheetTitle>New project</SheetTitle>
					<SheetDescription>
						Add a repository. Each workspace gets its own checkout of it.
					</SheetDescription>
				</SheetHeader>
				<form className="grid gap-4 px-4">
					<div className="grid gap-1.5">
						<Label htmlFor="project-name">Name</Label>
						<Input id="project-name" defaultValue="paradev" />
					</div>
					<div className="grid gap-1.5">
						<Label htmlFor="project-repo">Repository</Label>
						<Input
							id="project-repo"
							defaultValue="github.com/ParadevAI/Paradev"
						/>
					</div>
					<div className="grid gap-1.5">
						<Label htmlFor="project-branch">Default branch</Label>
						<Input id="project-branch" defaultValue="main" />
					</div>
				</form>
				<SheetFooter>
					<Button type="button">Create project</Button>
					<SheetClose asChild>
						<Button type="button" variant="outline">
							Cancel
						</Button>
					</SheetClose>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	),
	play: sheetIsOpen,
};

export const OpenedThenClosed: Story = {
	render: detailsOn("right"),
	play: async (context) => {
		const body = within(document.body);
		await userEvent.click(
			within(context.canvasElement).getByRole("button", {
				name: "Workspace details",
			}),
		);
		await sheetIsOpen(context);
		await userEvent.click(body.getByRole("button", { name: "Close" }));
		await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
		await expect(context.args.onOpenChange).toHaveBeenLastCalledWith(false);
	},
};
