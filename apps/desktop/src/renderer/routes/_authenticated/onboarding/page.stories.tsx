import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ContextType } from "react";
import {
	type StoryElectronAnswers,
	StoryElectronTrpcProvider,
} from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Route } from "./page";
import { SetupStepRowsProvider } from "./providers/SetupStepRowsProvider";
import type { SetupStepRows } from "./utils/setupStepRows";

const OnboardingSetupPage = Route.options.component as () => React.JSX.Element;

const GH_VERSION = "2.74.0";

const ghStatus = (installed: boolean, authenticated: boolean) => ({
	installed,
	authenticated,
	version: installed ? GH_VERSION : null,
	path: installed ? "/opt/homebrew/bin/gh" : null,
});

const GITHUB_ONLY: SetupStepRows = {
	git: false,
	gitHub: true,
	claude: false,
	codex: false,
	grok: false,
};

const NO_LOCAL_HOST = {
	machineId: "story-machine",
	activeHostUrl: null,
	activeOrganizationId: null,
	activeOrganizationName: null,
	hostServiceStatus: "stopped",
	waitForHostReady: async () => null,
} satisfies ContextType<typeof LocalHostServiceContext>;

const meta = {
	component: OnboardingSetupPage,
	decorators: [
		(Story, { parameters }) => (
			<StoryElectronTrpcProvider
				answers={(parameters.electron as StoryElectronAnswers) ?? {}}
			>
				<LocalHostServiceContext.Provider value={NO_LOCAL_HOST}>
					<SetupStepRowsProvider
						rows={(parameters.rows as SetupStepRows) ?? GITHUB_ONLY}
					>
						<div className="w-[680px]">
							<Story />
						</div>
					</SetupStepRowsProvider>
				</LocalHostServiceContext.Provider>
			</StoryElectronTrpcProvider>
		),
	],
} satisfies Meta<typeof OnboardingSetupPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const setupRow = async (canvasElement: HTMLElement, title: string) => {
	const heading = await within(canvasElement).findByText(title);
	return heading.closest(".rounded-lg") as HTMLElement;
};

const gitHubRow = (canvasElement: HTMLElement) =>
	setupRow(canvasElement, "GitHub CLI");

export const Checking: Story = {
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		await expect(row).toHaveTextContent("Checking…");
		await expect(within(row).queryByRole("button")).toBeNull();
	},
};

export const NotInstalled: Story = {
	parameters: {
		electron: {
			"system.detectGhCli": () => ghStatus(false, false),
			"system.detectBrew": () => ({ installed: true, version: "4.6.3" }),
		},
	},
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		await waitFor(() => expect(row).toHaveTextContent("Not installed"));
		await expect(
			within(row).getByRole("button", { name: "Install" }),
		).toBeEnabled();
	},
};

export const InstallDialog: Story = {
	parameters: NotInstalled.parameters,
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		await userEvent.click(
			await within(row).findByRole("button", { name: "Install" }),
		);
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			within(dialog).getByRole("heading", { name: "Install GitHub CLI" }),
		).toBeVisible();
	},
};

export const NotSignedIn: Story = {
	parameters: {
		electron: {
			"system.detectGhCli": () => ghStatus(true, false),
			"system.detectBrew": () => ({ installed: true, version: "4.6.3" }),
		},
	},
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		await waitFor(() => expect(row).toHaveTextContent("Not signed in"));
		await expect(
			within(row).getByRole("button", { name: "Sign in" }),
		).toBeEnabled();
	},
};

export const SignInDialog: Story = {
	parameters: NotSignedIn.parameters,
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		await userEvent.click(
			await within(row).findByRole("button", { name: "Sign in" }),
		);
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			within(dialog).getByRole("heading", { name: "Sign in to GitHub" }),
		).toBeVisible();
	},
};

export const SignInClosedReturnsFocus: Story = {
	parameters: NotSignedIn.parameters,
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		const signIn = await within(row).findByRole("button", { name: "Sign in" });
		await userEvent.click(signIn);
		const body = within(document.body);
		const dialog = await body.findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
		await waitFor(() => expect(signIn).toHaveFocus());
	},
};

let signedIn = false;

export const SignInSucceedsFocusesRow: Story = {
	parameters: {
		electron: {
			"system.detectGhCli": () => ghStatus(true, signedIn),
			"system.detectBrew": () => ({ installed: true, version: "4.6.3" }),
			"system.ghAuthLogin": () => {
				signedIn = true;
				return { type: "done" };
			},
		},
	},
	beforeEach: () => {
		signedIn = false;
	},
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		await userEvent.click(
			await within(row).findByRole("button", { name: "Sign in" }),
		);
		const body = within(document.body);
		await body.findByText("Connected to GitHub");
		await waitFor(() => expect(body.queryByRole("dialog")).toBeNull(), {
			timeout: 3000,
		});
		await expect(row).toHaveTextContent("Signed in");
		await expect(row).toHaveFocus();
	},
};

export const Connected: Story = {
	parameters: {
		electron: {
			"system.detectGhCli": () => ghStatus(true, true),
			"system.detectBrew": () => ({ installed: true, version: "4.6.3" }),
		},
	},
	play: async ({ canvasElement }) => {
		const row = await gitHubRow(canvasElement);
		await waitFor(() => expect(row).toHaveTextContent("Signed in"));
		await expect(within(row).queryByRole("button")).toBeNull();
	},
};

export const NoCodingAgent: Story = {
	parameters: {
		rows: { git: false, gitHub: false, claude: true, codex: true, grok: true },
		electron: {
			"codingAgents.status": () => ({
				installed: false,
				source: null,
				path: null,
				version: null,
				minVersion: "1.0.0",
				usable: false,
			}),
		},
	},
	play: async ({ canvasElement }) => {
		for (const title of ["Claude Code", "Codex", "Grok Build"]) {
			const row = await setupRow(canvasElement, title);
			await waitFor(() =>
				expect(row).toHaveTextContent(
					"Not installed · runs your chats and tasks",
				),
			);
			await expect(
				within(row).getByRole("button", { name: "Install" }),
			).toBeEnabled();
		}
	},
};
