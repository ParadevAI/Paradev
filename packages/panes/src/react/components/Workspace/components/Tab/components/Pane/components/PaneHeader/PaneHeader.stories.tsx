import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronDownIcon, PinIcon, TerminalIcon } from "lucide-react";
import { expect, fireEvent, fn, userEvent, within } from "storybook/test";
import { PaneHeaderActions } from "../../../../../../../PaneHeaderActions";
import {
	PANES,
	rendererContext,
	storyPaneActions,
	withPaneContexts,
} from "../../../../../../fixtures";
import { PaneHeader } from "./PaneHeader";

const actionsContent = (
	<PaneHeaderActions
		actions={storyPaneActions()}
		context={rendererContext({ parentDirection: "horizontal" })}
	/>
);

const meta = {
	title: "Panes/PaneHeader",
	component: PaneHeader,
	decorators: [
		(Story) => (
			<div className="w-[420px] overflow-hidden rounded-md border border-border bg-background">
				<Story />
			</div>
		),
		withPaneContexts,
	],
	args: {
		title: PANES.dev.data.title,
		icon: <TerminalIcon className="size-3.5" />,
		isActive: true,
		actionsContent,
		paneId: PANES.dev.id,
		onClick: fn(),
		onMiddleClick: fn(),
	},
} satisfies Meta<typeof PaneHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {
	play: async ({ args, canvasElement }) => {
		const title = await within(canvasElement).findByText(PANES.dev.data.title);
		await userEvent.click(title);
		await expect(args.onClick).toHaveBeenCalledTimes(1);
		fireEvent(title, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
		await expect(args.onMiddleClick).toHaveBeenCalledTimes(1);
	},
};

export const Inactive: Story = {
	args: { isActive: false },
};

export const ActiveInUnfocusedArea: Story = {
	parameters: { paneAreaFocused: false },
};

export const LongTitle: Story = {
	args: { title: PANES.longTitle.data.title },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const title = await canvas.findByTitle(PANES.longTitle.data.title);
		await expect(title.scrollWidth).toBeGreaterThan(title.clientWidth);
		await expect(canvas.getAllByRole("button")).toHaveLength(2);
	},
};

export const HeaderExtras: Story = {
	args: {
		headerExtras: (
			<span className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
				<PinIcon className="size-3" />
				Pinned
			</span>
		),
	},
};

export const CustomTitle: Story = {
	args: {
		titleContent: (
			<button
				type="button"
				className="flex items-center gap-1 rounded px-1 text-xs hover:bg-accent/60"
			>
				zsh: apps/desktop
				<ChevronDownIcon className="size-3" />
			</button>
		),
	},
};

export const Toolbar: Story = {
	args: {
		toolbar: (
			<div className="flex h-full w-full items-center gap-2 px-2">
				<div className="flex h-5 min-w-0 flex-1 items-center rounded bg-background px-2 text-xs text-muted-foreground">
					http://localhost:3000/dashboard
				</div>
				{actionsContent}
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("http://localhost:3000/dashboard"),
		).toBeVisible();
		await expect(
			canvas.queryByText(PANES.dev.data.title),
		).not.toBeInTheDocument();
	},
};

export const Cards: Story = {
	parameters: { paneAppearance: "cards" },
};
