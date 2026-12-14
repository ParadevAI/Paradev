import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { OverflowFadeText } from "./OverflowFadeText";

const LONG_TITLE =
	"fix(terminal): keep the scroll position when the pane is resized during a long build";

const meta = {
	title: "Overflow fade/Text",
	component: OverflowFadeText,
	args: { children: LONG_TITLE, className: "block text-sm" },
	decorators: [
		(Story) => (
			<div className="w-72 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OverflowFadeText>;

export default meta;
type Story = StoryObj<typeof meta>;

const label = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>("span.overflow-hidden");

export const Overflowing: Story = {
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(label(canvasElement)).toHaveClass("fade-edge-r"),
		);
	},
};

export const Fits: Story = {
	args: { children: "terminal-scroll-fix" },
	play: async ({ canvasElement }) => {
		await expect(label(canvasElement)).not.toHaveClass("fade-edge-r");
	},
};

export const WideFade: Story = {
	args: { fadeClassName: "fade-edge-r [--fade-edge-size:5rem]" },
	play: Overflowing.play,
};

const WORKSPACES = [
	{ name: "terminal-scroll-fix", count: "+128" },
	{ name: "cloud-usage-breakdown-by-workspace-and-member", count: "+912" },
	{ name: "storybook-upgrade", count: "+56" },
	{
		name: "stop-the-agent-session-when-its-workspace-is-archived",
		count: "+41",
	},
];

export const SidebarRows: Story = {
	render: (args) => (
		<div className="space-y-1">
			{WORKSPACES.map((workspace) => (
				<div
					key={workspace.name}
					className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent"
				>
					<OverflowFadeText {...args} className="flex-1 text-sm">
						{workspace.name}
					</OverflowFadeText>
					<span className="shrink-0 font-mono text-xs text-emerald-500">
						{workspace.count}
					</span>
				</div>
			))}
		</div>
	),
};
