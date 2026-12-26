import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import { PortForwardsProvider } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/providers/PortForwardsProvider";
import { withStoryRouter } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatSession/utils/chatStoryKit/fixtures/storyRouter";
import type { PortForward } from "shared/types";
import { expect, fn, userEvent, within } from "storybook/test";
import { WorkspacePortsList } from "./WorkspacePortsList";

const HOST_URL = "https://relay.example.com/hosts/org-1:box-1";
const WORKSPACE_ID = "ws-cloud-1";

function detectedPort(
	port: number,
	processName: string,
	label: string | null = null,
): DashboardSidebarPort {
	return {
		port,
		pid: 4000 + port,
		processName,
		terminalId: "term-1",
		workspaceId: WORKSPACE_ID,
		detectedAt: 0,
		address: "0.0.0.0",
		label,
		hostId: "box-1",
		hostType: "cloud",
		hostUrl: HOST_URL,
	};
}

const staleForward: PortForward = {
	id: `${HOST_URL}|${WORKSPACE_ID}|8080`,
	target: { hostUrl: HOST_URL, workspaceId: WORKSPACE_ID, remotePort: 8080 },
	status: { state: "active", localPort: 8080 },
	transport: "relay",
	connections: 0,
	explicit: true,
	localPort: 8080,
};

const webForward: PortForward = {
	id: `${HOST_URL}|${WORKSPACE_ID}|3000`,
	target: { hostUrl: HOST_URL, workspaceId: WORKSPACE_ID, remotePort: 3000 },
	status: { state: "active", localPort: 3000 },
	transport: "relay",
	connections: 0,
	explicit: true,
	localPort: 3000,
};

const EMPTY_STATE = /No ports yet/;

const meta = {
	component: WorkspacePortsList,
	decorators: [
		withStoryRouter,
		(Story) => (
			<div className="w-80 rounded-md border bg-popover">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof WorkspacePortsList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
	args: { ports: [], stale: [], onNavigate: () => {} },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(EMPTY_STATE)).toBeVisible();
		await expect(canvas.queryByRole("button")).toBeNull();
	},
};

export const DetectedPorts: Story = {
	args: {
		ports: [
			detectedPort(3000, "node", "web"),
			detectedPort(5173, "vite"),
			detectedPort(8765, "python3"),
		],
		stale: [],
		onNavigate: () => {},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText(EMPTY_STATE)).toBeNull();
		await expect(
			canvas.getAllByRole("button", { name: "Forward" }),
		).toHaveLength(3);
	},
};

export const Forwarded: Story = {
	args: {
		ports: [detectedPort(3000, "node", "Web"), detectedPort(3001, "node")],
		stale: [],
		onNavigate: fn(),
	},
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{ "portForwards.subscribe": () => [webForward] }}
			>
				<PortForwardsProvider>
					<Story />
				</PortForwardsProvider>
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const row = await canvas.findByRole("button", {
			name: "Open localhost:3000",
		});
		await expect(row).toHaveTextContent("Web");
		await expect(canvas.getByRole("button", { name: "Stop" })).toBeVisible();
		await expect(
			canvas.getAllByRole("button", { name: "Forward" }),
		).toHaveLength(1);
		await userEvent.click(within(row).getByText("Web"));
		await expect(args.onNavigate).toHaveBeenCalledTimes(1);
	},
};

export const ForwardNoLongerDetected: Story = {
	args: {
		ports: [detectedPort(3000, "node")],
		stale: [staleForward],
		onNavigate: () => {},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Not detected in the workspace right now"),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Open localhost:8080" }),
		).toBeVisible();
	},
};
