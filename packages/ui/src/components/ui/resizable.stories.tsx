import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
} from "./resizable";

function Pane({ children }: { children: string }) {
	return (
		<div className="flex h-full items-center justify-center p-4 text-sm">
			{children}
		</div>
	);
}

const meta = {
	title: "UI/Resizable",
	component: ResizablePanelGroup,
	args: { direction: "horizontal", onLayout: fn() },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<div className="h-80 w-[720px] overflow-hidden rounded-lg border">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ResizablePanelGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Horizontal: Story = {
	render: (args) => (
		<ResizablePanelGroup {...args}>
			<ResizablePanel defaultSize={30} minSize={20}>
				<Pane>Workspaces</Pane>
			</ResizablePanel>
			<ResizableHandle />
			<ResizablePanel defaultSize={70}>
				<Pane>Terminal</Pane>
			</ResizablePanel>
		</ResizablePanelGroup>
	),
};

export const Vertical: Story = {
	args: { direction: "vertical" },
	render: (args) => (
		<ResizablePanelGroup {...args}>
			<ResizablePanel defaultSize={65}>
				<Pane>Chat</Pane>
			</ResizablePanel>
			<ResizableHandle />
			<ResizablePanel defaultSize={35} minSize={15}>
				<Pane>Terminal</Pane>
			</ResizablePanel>
		</ResizablePanelGroup>
	),
};

export const WithHandle: Story = {
	render: (args) => (
		<ResizablePanelGroup {...args}>
			<ResizablePanel defaultSize={50}>
				<Pane>Changes</Pane>
			</ResizablePanel>
			<ResizableHandle withHandle />
			<ResizablePanel defaultSize={50}>
				<Pane>Diff</Pane>
			</ResizablePanel>
		</ResizablePanelGroup>
	),
};

export const VerticalWithHandle: Story = {
	args: { direction: "vertical" },
	render: (args) => (
		<ResizablePanelGroup {...args}>
			<ResizablePanel defaultSize={50}>
				<Pane>Browser</Pane>
			</ResizablePanel>
			<ResizableHandle withHandle />
			<ResizablePanel defaultSize={50}>
				<Pane>Console</Pane>
			</ResizablePanel>
		</ResizablePanelGroup>
	),
};

export const LargeHitArea: Story = {
	render: (args) => (
		<ResizablePanelGroup {...args}>
			<ResizablePanel defaultSize={40}>
				<Pane>Files</Pane>
			</ResizablePanel>
			<ResizableHandle hitAreaSize="large" />
			<ResizablePanel defaultSize={60}>
				<Pane>Editor</Pane>
			</ResizablePanel>
		</ResizablePanelGroup>
	),
};

export const DisabledHandle: Story = {
	render: (args) => (
		<ResizablePanelGroup {...args}>
			<ResizablePanel defaultSize={25}>
				<Pane>Pinned sidebar</Pane>
			</ResizablePanel>
			<ResizableHandle withHandle disabled />
			<ResizablePanel defaultSize={75}>
				<Pane>Terminal</Pane>
			</ResizablePanel>
		</ResizablePanelGroup>
	),
};

export const Nested: Story = {
	render: (args) => (
		<ResizablePanelGroup {...args}>
			<ResizablePanel defaultSize={25} minSize={15}>
				<Pane>Workspaces</Pane>
			</ResizablePanel>
			<ResizableHandle withHandle />
			<ResizablePanel defaultSize={75}>
				<ResizablePanelGroup direction="vertical">
					<ResizablePanel defaultSize={60}>
						<Pane>Chat</Pane>
					</ResizablePanel>
					<ResizableHandle withHandle />
					<ResizablePanel defaultSize={40}>
						<Pane>Terminal</Pane>
					</ResizablePanel>
				</ResizablePanelGroup>
			</ResizablePanel>
		</ResizablePanelGroup>
	),
};
