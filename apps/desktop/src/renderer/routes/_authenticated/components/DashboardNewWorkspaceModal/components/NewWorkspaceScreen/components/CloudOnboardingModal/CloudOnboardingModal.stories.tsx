import type { Meta, StoryObj } from "@storybook/react-vite";
import { Toaster, toast } from "@superset/ui/sonner";
import { type ReactNode, useEffect } from "react";
import { ChoosePrimaryStep } from "renderer/routes/_authenticated/components/ChoosePrimaryStep";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import { PickRepositoriesStep } from "renderer/routes/_authenticated/components/PickRepositoriesStep";
import { useThemeStore } from "renderer/stores/theme";
import { darkTheme } from "shared/themes";
import { fn } from "storybook/test";
import {
	type CloudAccountAgent,
	listCloudAccountAgents,
} from "../../hooks/useCloudAccountAgents";
import {
	AgentAccountAdd,
	AgentAccountList,
	ClaudeSignInPanel,
	DeviceCodePanel,
} from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import type { CloudOnboardingStep } from "./types";

useThemeStore.setState({ activeTheme: darkTheme });

const ORGANIZATION_ID = "00000000-0000-4000-8000-000000000001";
const ALL_STEPS: CloudOnboardingStep[] = ["github", "environment", "account"];
const REPOSITORIES = [
	{ id: "repo-web", name: "web", fullName: "acme/web" },
	{ id: "repo-api", name: "api", fullName: "acme/api" },
	{ id: "repo-docs", name: "docs", fullName: "acme/docs" },
	{ id: "repo-mobile", name: "mobile", fullName: "acme/mobile" },
	{ id: "repo-infra", name: "infra", fullName: "acme/infra" },
];
const INSTALLATION = {
	id: "installation-1",
	installationId: "1001",
	accountLogin: "acme",
	accountType: "Organization",
};
const CLAUDE_ADDED = { claude: "ada@example.com" };

const cloudTrpcMocks = {
	"integration.github.listRepositories": () => REPOSITORIES,
	"integration.github.triggerSync": () => ({ success: true }),
	"githubUser.connect": () => ({ url: "https://github.com" }),
};

function Modal({
	steps,
	currentStep,
	children,
}: {
	steps: CloudOnboardingStep[];
	currentStep: CloudOnboardingStep | null;
	children: ReactNode;
}) {
	return (
		<CloudOnboardingDialog
			currentStep={currentStep}
			onClose={fn()}
			steps={steps}
		>
			{children}
		</CloudOnboardingDialog>
	);
}

function accountAgents(
	cloudAccounts: Record<string, string> = {},
): CloudAccountAgent[] {
	return listCloudAccountAgents().map((agent) => ({
		...agent,
		cloudAccountLabel: cloudAccounts[agent.id] ?? null,
	}));
}

function AccountList({
	steps,
	cloudAccounts,
}: {
	steps: CloudOnboardingStep[];
	cloudAccounts?: Record<string, string>;
}) {
	return (
		<Modal currentStep="account" steps={steps}>
			<AgentAccountList
				agents={accountAgents(cloudAccounts)}
				onContinue={fn()}
				onOpenAgent={fn()}
				standalone={steps.length === 1}
			/>
		</Modal>
	);
}

function AccountAdd({
	steps,
	agentId,
	cloudAccounts,
	panel,
}: {
	steps: CloudOnboardingStep[];
	agentId: string;
	cloudAccounts?: Record<string, string>;
	panel?: ReactNode;
}) {
	const agent = accountAgents(cloudAccounts).find(
		(candidate) => candidate.id === agentId,
	);
	if (!agent) return null;
	return (
		<Modal currentStep="account" steps={steps}>
			<AgentAccountAdd
				agent={agent}
				onBack={fn()}
				onSubmit={fn()}
				panel={panel}
			/>
		</Modal>
	);
}

function TerminalPlaceholder() {
	return (
		<pre className="h-full font-mono text-xs text-muted-foreground">
			$ claude setup-token
		</pre>
	);
}

function StartingToast() {
	useEffect(() => {
		const id = toast.loading("Starting cloud workspace…", {
			description: "Fix the typo in the page title",
		});
		return () => {
			toast.dismiss(id);
		};
	}, []);
	return null;
}

const meta = {
	title: "NewWorkspace/CloudOnboardingModal",
	parameters: { layout: "fullscreen", cloudTrpcMocks },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const A1ConnectGitHub: Story = {
	render: () => (
		<Modal currentStep="github" steps={ALL_STEPS}>
			<ConnectGitHubStep
				accountAvailable
				accountLogin={null}
				appAccountLogin={null}
				isLoading={false}
				onContinue={fn()}
				onInstallApp={fn()}
			/>
		</Modal>
	),
};

export const A2GitHubConnected: Story = {
	render: () => (
		<Modal currentStep="github" steps={ALL_STEPS}>
			<ConnectGitHubStep
				accountAvailable
				accountLogin="ada"
				appAccountLogin="acme"
				isLoading={false}
				onContinue={fn()}
				onInstallApp={fn()}
			/>
		</Modal>
	),
};

export const A3PickRepositories: Story = {
	render: () => (
		<Modal currentStep="environment" steps={ALL_STEPS}>
			<PickRepositoriesStep
				accountLogin="ada"
				initialSelectedIds={["repo-web", "repo-api"]}
				installation={INSTALLATION}
				isStarting={false}
				onContinue={fn()}
				onManageEnvironments={fn()}
				onUpgrade={fn()}
				organizationId={ORGANIZATION_ID}
				startsAgent={false}
			/>
		</Modal>
	),
};

export const A4ChoosePrimary: Story = {
	render: () => (
		<Modal currentStep="environment" steps={ALL_STEPS}>
			<ChoosePrimaryStep
				isStarting={false}
				onBack={fn()}
				onGetStarted={fn()}
				repositories={REPOSITORIES.slice(0, 2)}
				startsAgent={false}
			/>
		</Modal>
	),
};

export const A5AccountList: Story = {
	render: () => <AccountList steps={ALL_STEPS} />,
};

export const A6ClaudeAdd: Story = {
	render: () => <AccountAdd agentId="claude" steps={ALL_STEPS} />,
};

export const A7ClaudeSigningIn: Story = {
	render: () => (
		<AccountAdd
			agentId="claude"
			panel={
				<ClaudeSignInPanel
					agentLabel="Claude Code"
					terminal={<TerminalPlaceholder />}
				/>
			}
			steps={ALL_STEPS}
		/>
	),
};

export const A8ClaudeAdded: Story = {
	render: () => <AccountList cloudAccounts={CLAUDE_ADDED} steps={ALL_STEPS} />,
};

export const A9CodexDeviceCode: Story = {
	render: () => (
		<AccountAdd
			agentId="codex"
			cloudAccounts={CLAUDE_ADDED}
			panel={
				<DeviceCodePanel
					onOpenChatgptSettings={fn()}
					onOpenSignInPage={fn()}
					onRestart={fn()}
					userCode="WXYZ-12345"
				/>
			}
			steps={ALL_STEPS}
		/>
	),
};

export const A10BothAdded: Story = {
	render: () => (
		<AccountList
			cloudAccounts={{ claude: "ada@example.com", codex: "ada@example.com" }}
			steps={ALL_STEPS}
		/>
	),
};

export const A11WorkspaceStarting: Story = {
	render: () => (
		<>
			<Toaster position="bottom-right" />
			<StartingToast />
		</>
	),
};

export const B1TeammateList: Story = {
	render: () => <AccountList steps={["account"]} />,
};

export const B2TeammateClaudeAdd: Story = {
	render: () => <AccountAdd agentId="claude" steps={["account"]} />,
};

export const B3TeammateClaudeAdded: Story = {
	render: () => (
		<AccountList cloudAccounts={CLAUDE_ADDED} steps={["account"]} />
	),
};
