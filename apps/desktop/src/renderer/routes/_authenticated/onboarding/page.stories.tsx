import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	type StoryElectronAnswers,
	StoryElectronTrpcProvider,
} from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Route } from "./page";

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
				<div className="w-[680px]">
					<Story />
				</div>
			</StoryElectronTrpcProvider>
		),
	],
} satisfies Meta<typeof OnboardingSetupPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const tile = (canvasElement: HTMLElement, name: RegExp) =>
	within(canvasElement).findByRole("button", { name });

export const Checking: Story = {
	play: async ({ canvasElement }) => {
		const button = await tile(canvasElement, /Install GitHub CLI/);
		await expect(button).toBeDisabled();
		await expect(button).toHaveTextContent("Checking…");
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
		const button = await tile(canvasElement, /Install GitHub CLI/);
		await waitFor(() => expect(button).toHaveTextContent("Not installed"));
		await expect(button).toBeEnabled();
	},
};

export const InstallDialog: Story = {
	parameters: NotInstalled.parameters,
	play: async ({ canvasElement }) => {
		const button = await tile(canvasElement, /Install GitHub CLI/);
		await waitFor(() => expect(button).toHaveTextContent("Not installed"));
		await userEvent.click(button);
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
		const button = await tile(canvasElement, /Sign in to GitHub/);
		await expect(button).toHaveTextContent("Not signed in");
		await expect(button).toBeEnabled();
	},
};

export const SignInDialog: Story = {
	parameters: NotSignedIn.parameters,
	play: async ({ canvasElement }) => {
		await userEvent.click(await tile(canvasElement, /Sign in to GitHub/));
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			within(dialog).getByRole("heading", { name: "Sign in to GitHub CLI" }),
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
		const button = await tile(canvasElement, /GitHub CLI/);
		await waitFor(() => expect(button).toHaveTextContent("Connected"));
	},
};
