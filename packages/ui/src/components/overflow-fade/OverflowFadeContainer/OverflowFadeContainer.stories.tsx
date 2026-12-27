import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { OverflowFadeContainer } from "./OverflowFadeContainer";

const TABS = [
	"Changes",
	"Terminal",
	"Pull request",
	"Checks",
	"Agent chat",
	"Browser preview",
	"Environment",
	"Activity",
];

const BRANCHES = [
	"main",
	"terminal-scroll-fix",
	"cloud-usage-breakdown",
	"storybook-upgrade",
	"archive-stops-session",
	"billing-page-redesign",
	"mobile-push-notifications",
	"plugin-marketplace-search",
	"faster-worktree-create",
	"i18n-japanese-catalog",
];

const meta = {
	title: "Overflow fade/Container",
	component: OverflowFadeContainer,
	args: {
		className: "flex gap-1 overflow-x-auto",
		onOverflowChange: fn(),
		children: TABS.map((tab) => (
			<span
				key={tab}
				className="shrink-0 rounded-md border px-3 py-1.5 text-sm whitespace-nowrap"
			>
				{tab}
			</span>
		)),
	},
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OverflowFadeContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

const scroller = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>(
		".overflow-x-auto, .overflow-y-auto",
	);

export const RightEdge: Story = {
	play: async ({ canvasElement, args }) => {
		await waitFor(() =>
			expect(scroller(canvasElement)).toHaveClass("fade-edge-r"),
		);
		await expect(args.onOverflowChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ hasOverflowX: true, canScrollRight: true }),
		);
	},
};

export const BothEdgesWhileScrolled: Story = {
	args: { fadeEdges: ["left", "right"] },
	play: async ({ canvasElement }) => {
		const node = scroller(canvasElement);
		if (!node) throw new Error("No scroll container");
		node.scrollLeft = 120;
		await waitFor(() => expect(node).toHaveClass("fade-edge-l", "fade-edge-r"));
	},
};

export const ScrolledToEnd: Story = {
	args: { fadeEdges: ["left", "right"] },
	play: async ({ canvasElement }) => {
		const node = scroller(canvasElement);
		if (!node) throw new Error("No scroll container");
		node.scrollLeft = node.scrollWidth;
		await waitFor(() => expect(node).toHaveClass("fade-edge-l"));
		await expect(node).not.toHaveClass("fade-edge-r");
	},
};

export const NoOverflow: Story = {
	args: {
		children: TABS.slice(0, 3).map((tab) => (
			<span
				key={tab}
				className="shrink-0 rounded-md border px-3 py-1.5 text-sm"
			>
				{tab}
			</span>
		)),
	},
	play: async ({ canvasElement, args }) => {
		await expect(scroller(canvasElement)).not.toHaveClass("fade-edge-r");
		await expect(args.onOverflowChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ hasOverflowX: false }),
		);
	},
};

export const VerticalList: Story = {
	args: {
		fadeEdges: ["top", "bottom"],
		className: "h-48 overflow-y-auto rounded-md border",
		children: BRANCHES.map((branch) => (
			<div key={branch} className="px-3 py-2 font-mono text-sm">
				{branch}
			</div>
		)),
	},
	play: async ({ canvasElement }) => {
		const node = scroller(canvasElement);
		if (!node) throw new Error("No scroll container");
		node.scrollTop = 60;
		await waitFor(() => expect(node).toHaveClass("fade-edge-t", "fade-edge-b"));
	},
};

export const LargeFade: Story = {
	args: {
		className: "flex gap-1 overflow-x-auto [--fade-edge-size:6rem]",
	},
	play: RightEdge.play,
};
