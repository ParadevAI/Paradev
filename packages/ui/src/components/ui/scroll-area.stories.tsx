import type { Meta, StoryObj } from "@storybook/react-vite";
import { ScrollArea, ScrollBar } from "./scroll-area";

const branches = [
	"main",
	"fix/terminal-resize",
	"feat/cloud-restart",
	"feat/usage-overage",
	"fix/checkout-error",
	"chore/storybook-11",
	"fix/sparse-clone-manifest",
	"feat/mobile-live-activity",
	"fix/pane-keepalive",
	"feat/per-file-staging",
	"fix/host-service-oom",
	"feat/agent-tree-mode",
	"docs/plugin-authoring",
	"fix/relay-dial-version",
	"feat/workspace-tags",
	"fix/i18n-catalog-order",
];

const changedFiles = [
	"apps/desktop/src/renderer/screens/main/components/WorkspaceView/TerminalPane/TerminalPane.tsx",
	"packages/host-service/src/terminal/pty/adoptedPty/adoptedPty.node-test.ts",
	"packages/trpc/src/router/workspaces/procedures/restartCloudWorkspace/restartCloudWorkspace.ts",
	"packages/ui/src/components/CloudUsagePage/components/UsageBreakdown/UsageBreakdown.tsx",
];

const meta = {
	title: "UI/ScrollArea",
	component: ScrollArea,
	args: { type: "always" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ScrollArea>;

export default meta;
type Story = StoryObj<typeof meta>;

function BranchList({ names }: { names: string[] }) {
	return (
		<ul className="p-3 text-sm">
			{names.map((name) => (
				<li key={name} className="border-b py-2 last:border-b-0">
					{name}
				</li>
			))}
		</ul>
	);
}

export const Vertical: Story = {
	args: { className: "h-64 w-72 rounded-md border" },
	render: (args) => (
		<ScrollArea {...args}>
			<BranchList names={branches} />
		</ScrollArea>
	),
};

export const Horizontal: Story = {
	args: { className: "w-96 rounded-md border" },
	render: (args) => (
		<ScrollArea {...args}>
			<ul className="w-max p-3 font-mono text-xs">
				{changedFiles.map((file) => (
					<li key={file} className="py-1">
						{file}
					</li>
				))}
			</ul>
			<ScrollBar orientation="horizontal" />
		</ScrollArea>
	),
};

export const BothDirections: Story = {
	args: { className: "h-40 w-96 rounded-md border" },
	render: (args) => (
		<ScrollArea {...args}>
			<ul className="w-max p-3 font-mono text-xs">
				{[...changedFiles, ...branches].map((line) => (
					<li key={line} className="py-1">
						{line}
					</li>
				))}
			</ul>
			<ScrollBar orientation="horizontal" />
		</ScrollArea>
	),
};

export const ContentFits: Story = {
	args: { className: "h-64 w-72 rounded-md border" },
	render: (args) => (
		<ScrollArea {...args}>
			<BranchList names={branches.slice(0, 3)} />
		</ScrollArea>
	),
};

export const ScrollbarOnHover: Story = {
	args: { type: "hover", className: "h-64 w-72 rounded-md border" },
	render: Vertical.render,
};
