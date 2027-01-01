import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ContextType, type ReactNode, useState } from "react";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import type { UsageLogins } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useHostUsageLogins";
import type { RouterSignIn } from "renderer/routes/_authenticated/components/CodingAgentSetup/utils/agentSignInState";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { expect, within } from "storybook/test";
import { AgentInstallRow } from "./AgentInstallRow";

const HOST_URL = "http://127.0.0.1:51741";

const LOCAL_HOST = {
	machineId: "story-machine",
	activeHostUrl: HOST_URL,
	activeOrganizationId: "story-organization",
	activeOrganizationName: "Acme",
	hostServiceStatus: "running",
	waitForHostReady: async () => HOST_URL,
} satisfies ContextType<typeof LocalHostServiceContext>;

const ownInstall = {
	installed: true,
	source: "path",
	path: "/opt/homebrew/bin/claude",
	version: "2.1.334",
	minVersion: "2.0.0",
	usable: true,
};

const noLocalLogin: UsageLogins = {
	homeDir: "/Users/alex",
	claudeDefaultFingerprint: null,
	claudeDefaultSignedIn: false,
	claudeDefaultEmail: null,
	claude: [],
	codex: [],
};

const lapsedLocalLogin: UsageLogins = {
	...noLocalLogin,
	claudeDefaultSignedIn: true,
	claudeDefaultEmail: "alex@example.com",
};

const addedAccount: RouterAccount = {
	id: "8f0c2a5e-1d3b-4c6a-9e7f-0a1b2c3d4e5f",
	agent: "claude",
	kind: "subscription",
	provider: "anthropic",
	label: "Claude Code",
	email: null,
	plan: null,
	hint: "…fgAA",
	isDefault: true,
	priority: 0,
	status: "ok",
	statusDetail: null,
	quota: [],
	quotaAt: null,
	expiresAt: null,
	lastUsedAt: null,
	createdAt: "2026-11-01T00:00:00.000Z",
};

interface HostData {
	status: unknown;
	logins: UsageLogins;
	router: RouterSignIn;
}

function HostDataProvider({
	data,
	children,
}: {
	data: HostData;
	children: ReactNode;
}) {
	const [queryClient] = useState(() => {
		const client = new QueryClient({
			defaultOptions: {
				queries: { staleTime: Number.POSITIVE_INFINITY, retry: false },
			},
		});
		client.setQueryData(["host-usage-logins", HOST_URL], data.logins);
		client.setQueryData(
			["host-agent-router", "accounts", HOST_URL],
			data.router,
		);
		return client;
	});
	return (
		<QueryClientProvider client={queryClient}>
			<LocalHostServiceContext.Provider value={LOCAL_HOST}>
				{children}
			</LocalHostServiceContext.Provider>
		</QueryClientProvider>
	);
}

const meta = {
	component: AgentInstallRow,
	args: { agent: "claude" },
	parameters: {
		host: {
			status: ownInstall,
			logins: lapsedLocalLogin,
			router: { accounts: [], localDefaultAgents: [] },
		} satisfies HostData,
	},
	decorators: [
		(Story, { parameters }) => {
			const host = parameters.host as HostData;
			return (
				<StoryElectronTrpcProvider
					answers={{ "codingAgents.status": () => host.status }}
				>
					<HostDataProvider data={host}>
						<div className="w-[680px]">
							<Story />
						</div>
					</HostDataProvider>
				</StoryElectronTrpcProvider>
			);
		},
	],
} satisfies Meta<typeof AgentInstallRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotInstalled: Story = {
	parameters: {
		host: {
			...meta.parameters.host,
			status: {
				...ownInstall,
				installed: false,
				source: null,
				path: null,
				version: null,
				usable: false,
			},
		},
	},
};

export const InstalledByParadev: Story = {
	parameters: {
		host: {
			...meta.parameters.host,
			status: { ...ownInstall, source: "paradev" },
		},
	},
};

export const GrokNeedsLogin: Story = {
	args: { agent: "grok" },
	parameters: {
		host: {
			...meta.parameters.host,
			status: {
				...ownInstall,
				source: "paradev",
				path: "/Users/alex/.paradev/agents/bin/grok",
				version: "2.0.31",
				minVersion: "2.0.31",
				grokSignedIn: false,
			},
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Grok Build")).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Sign in" })).toBeEnabled();
		await expect(canvas.getByRole("button", { name: "Update" })).toBeEnabled();
	},
};

export const SignedInWithLapsedToken: Story = {};

/** Installed by the user and signed in: nothing to do, so the row is hidden. */
export const SignedInThroughParadev: Story = {
	parameters: {
		host: {
			...meta.parameters.host,
			logins: noLocalLogin,
			router: { accounts: [addedAccount], localDefaultAgents: [] },
		},
	},
	play: async ({ canvasElement }) => {
		await expect(canvasElement).not.toHaveTextContent("Installed");
	},
};

export const NotSignedInWhileLocalLoginIsDefault: Story = {
	parameters: {
		host: {
			...meta.parameters.host,
			logins: noLocalLogin,
			router: { accounts: [addedAccount], localDefaultAgents: ["claude"] },
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", { name: "Sign in" }),
		).toBeEnabled();
	},
};
