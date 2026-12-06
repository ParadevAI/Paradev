import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	Columns2Icon,
	ExternalLinkIcon,
	Maximize2Icon,
	PinIcon,
	RefreshCwIcon,
	Rows2Icon,
	XIcon,
} from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { rendererContext, type StoryPaneData } from "../Workspace/fixtures";
import { PaneHeaderActions } from "./PaneHeaderActions";

const StoryPaneHeaderActions = PaneHeaderActions<StoryPaneData>;

const meta = {
	title: "Panes/PaneHeaderActions",
	component: StoryPaneHeaderActions,
	decorators: [
		(Story) => (
			<div className="flex h-7 w-fit items-center rounded-md border border-border bg-muted/30 px-3">
				<Story />
			</div>
		),
	],
	args: {
		context: rendererContext(),
		actions: [
			{
				key: "split",
				icon: <Columns2Icon className="size-3.5" />,
				tooltip: "Split pane",
				onClick: fn(),
			},
			{
				key: "close",
				icon: <XIcon className="size-3.5" />,
				tooltip: "Close pane",
				onClick: fn(),
			},
		],
	},
} satisfies Meta<typeof StoryPaneHeaderActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SplitAndClose: Story = {
	play: async ({ args, canvasElement }) => {
		const [splitButton, closeButton] =
			await within(canvasElement).findAllByRole("button");
		if (!splitButton || !closeButton) throw new Error("Two actions expected");
		await userEvent.click(closeButton);
		await expect(args.actions[1]?.onClick).toHaveBeenCalledWith(args.context);
		await expect(args.actions[0]?.onClick).not.toHaveBeenCalled();
	},
};

export const TooltipOnFocus: Story = {
	play: async () => {
		await userEvent.tab();
		await expect(
			await within(document.body).findByRole("tooltip"),
		).toHaveTextContent("Split pane");
	},
};

/** A string tooltip names the button. */
export const NamedByTooltip: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Split pane" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Close pane" }),
		).toBeVisible();
	},
};

/** No tooltip: the label alone names the button. */
export const WithoutTooltips: Story = {
	args: {
		actions: [
			{
				key: "split",
				label: "Split pane",
				icon: <Columns2Icon className="size-3.5" />,
				onClick: fn(),
			},
			{
				key: "close",
				label: "Close pane",
				icon: <XIcon className="size-3.5" />,
				onClick: fn(),
			},
		],
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Close pane" }),
		).toBeVisible();
	},
};

/** A rich tooltip cannot name the button, so the label does. */
export const RichTooltipWithLabel: Story = {
	args: {
		actions: [
			{
				key: "split",
				label: "Split pane",
				icon: <Columns2Icon className="size-3.5" />,
				tooltip: (
					<span className="flex items-center gap-2">
						Split pane <kbd>⌘D</kbd>
					</span>
				),
				onClick: fn(),
			},
		],
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Split pane" }),
		).toBeVisible();
	},
};

export const ResolvedFromContext: Story = {
	args: {
		context: rendererContext({ parentDirection: "horizontal", pinned: true }),
		actions: [
			{
				key: "split",
				icon: (context) =>
					context.pane.parentDirection === "horizontal" ? (
						<Rows2Icon className="size-3.5" />
					) : (
						<Columns2Icon className="size-3.5" />
					),
				tooltip: (context) =>
					context.pane.parentDirection === "horizontal"
						? "Split down"
						: "Split right",
				onClick: fn(),
			},
			{
				key: "pin",
				icon: (context) => (
					<PinIcon
						className={
							context.pane.pinned
								? "size-3.5 fill-current text-foreground"
								: "size-3.5"
						}
					/>
				),
				tooltip: (context) => (context.pane.pinned ? "Pinned" : "Pin pane"),
				onClick: fn(),
			},
		],
	},
	play: async () => {
		await userEvent.tab();
		await expect(
			await within(document.body).findByRole("tooltip"),
		).toHaveTextContent("Split down");
	},
};

export const SingleAction: Story = {
	args: {
		actions: [
			{
				key: "close",
				icon: <XIcon className="size-3.5" />,
				tooltip: "Close pane",
				onClick: fn(),
			},
		],
	},
};

export const ManyActions: Story = {
	args: {
		actions: [
			{
				key: "reload",
				icon: <RefreshCwIcon className="size-3.5" />,
				tooltip: "Reload",
				onClick: fn(),
			},
			{
				key: "open",
				icon: <ExternalLinkIcon className="size-3.5" />,
				tooltip: "Open in browser",
				onClick: fn(),
			},
			{
				key: "new-tab",
				icon: <Maximize2Icon className="size-3.5" />,
				tooltip: "Move to a new tab",
				onClick: fn(),
			},
			{
				key: "split",
				icon: <Columns2Icon className="size-3.5" />,
				tooltip: "Split pane",
				onClick: fn(),
			},
			{
				key: "close",
				icon: <XIcon className="size-3.5" />,
				tooltip: "Close pane",
				onClick: fn(),
			},
		],
	},
};
