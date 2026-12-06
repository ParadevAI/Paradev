import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	type StoryElectronAnswers,
	StoryElectronTrpcProvider,
} from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Route } from "./page";
import { SetupStepRowsProvider } from "./providers/SetupStepRowsProvider";

const OnboardingSetupPage = Route.options.component as () => React.JSX.Element;

const GH_VERSION = "2.74.0";

const ghStatus = (installed: boolean, authenticated: boolean) => ({
	installed,
	authenticated,
	version: installed ? GH_VERSION : null,
	path: installed ? "/opt/homebrew/bin/gh" : null,
});

const meta = {
	component: OnboardingSetupPage,
	decorators: [
		(Story, { parameters }) => (
			<StoryElectronTrpcProvider
				answers={(parameters.electron as StoryElectronAnswers) ?? {}}
			>
				<SetupStepRowsProvider rows={{ git: false, gitHub: true }}>
					<div className="w-[680px]">
						<Story />
					</div>
				</SetupStepRowsProvider>
			</StoryElectronTrpcProvider>
		),
	],
} satisfies Meta<typeof OnboardingSetupPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const gitHubRow = async (canvasElement: HTMLElement) => {
	const title = await within(canvasElement).findByText("GitHub CLI");
	return title.closest(".rounded-lg") as HTMLElement;
};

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
