import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { AgentSignIn } from "../../../../../../../../../../providers/TurnFailureActionsProvider";
import {
	LONG_PATH,
	LONG_WORD,
} from "../../../../../../../ToolCallRow/fixtures";
import { expectNoPageScroll } from "../../../../../../../ToolCallRow/storyChecks";
import { AgentSignInDialog } from "./AgentSignInDialog";

const never = () => new Promise<never>(() => {});

const command: AgentSignIn = {
	label: "Claude",
	mode: "command",
	command: "claude auth login",
};

const token: AgentSignIn = {
	label: "Claude",
	mode: "token",
	saveToken: async () => {},
	saveApiKey: async () => {},
};

const device: AgentSignIn = {
	label: "Codex",
	mode: "device",
	openUrl: fn(),
	startDeviceCode: async () => ({
		userCode: "K7QM-4XPD",
		verificationUrl: "https://auth.example.com/device",
		handle: "handle",
		intervalSeconds: 5,
	}),
	waitForDeviceCode: never,
	saveApiKey: async () => {},
};

const meta = {
	component: AgentSignInDialog,
	args: {
		open: true,
		onOpenChange: fn(),
		signIn: command,
		restartAndContinue: async (): Promise<boolean> => true,
	},
} satisfies Meta<typeof AgentSignInDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function dialog() {
	const node = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(node).toBeVisible());
	return within(node);
}

export const Command: Story = {};

export const Token: Story = { args: { signIn: token } };

export const Device: Story = { args: { signIn: device } };

export const DeviceCode: Story = {
	args: { signIn: device },
	play: async () => {
		const view = await dialog();
		await userEvent.click(
			view.getByRole("button", { name: "Open ChatGPT to sign in" }),
		);
		await expect(await view.findByText("K7QM-4XPD")).toBeVisible();
	},
};

export const DeviceCodeFailed: Story = {
	args: {
		signIn: {
			...device,
			startDeviceCode: async () => {
				throw new Error("Device code sign-in is turned off for this account.");
			},
		},
	},
	play: async () => {
		const view = await dialog();
		await userEvent.click(
			view.getByRole("button", { name: "Open ChatGPT to sign in" }),
		);
		await expect(await view.findByRole("alert")).toBeVisible();
	},
};

export const ApiKey: Story = {
	args: { signIn: token },
	play: async () => {
		const view = await dialog();
		await userEvent.click(view.getByText("Paste an API key instead"));
		await expect(view.getByLabelText("API key")).toHaveFocus();
	},
};

export const SigningIn: Story = {
	args: { signIn: { ...token, saveToken: never } },
	play: async () => {
		const view = await dialog();
		await userEvent.type(view.getByLabelText("Token"), "sk-ant-oat01-story");
		await userEvent.keyboard("{Enter}");
		await expect(await view.findByText("Signing in…")).toBeVisible();
	},
};

export const Restarting: Story = {
	args: { restartAndContinue: never },
	play: async () => {
		const view = await dialog();
		await userEvent.click(view.getByRole("button", { name: "I've signed in" }));
		await expect(await view.findByText("Restarting Claude…")).toBeVisible();
	},
};

export const RestartFailed: Story = {
	args: { restartAndContinue: async () => false },
	play: async () => {
		const view = await dialog();
		await userEvent.click(view.getByRole("button", { name: "I've signed in" }));
		await expect(
			await view.findByRole("button", { name: "Try again" }),
		).toBeVisible();
	},
};

export const TokenRefused: Story = {
	args: {
		signIn: {
			...token,
			saveToken: async () => {
				throw new Error(`The provider refused it: ${LONG_WORD}`);
			},
		},
	},
	play: async () => {
		const view = await dialog();
		await userEvent.type(view.getByLabelText("Token"), "bad-token");
		await userEvent.keyboard("{Enter}");
		await expect(await view.findByRole("alert")).toBeVisible();
		await expectNoPageScroll();
	},
};

export const LongCommand: Story = {
	args: {
		signIn: {
			...command,
			command: `${LONG_PATH} auth login --profile ${LONG_WORD}`,
		},
	},
	play: async () => {
		const view = await dialog();
		const box = (
			await within(document.body).findByRole("dialog")
		).getBoundingClientRect();
		const code = view.getByText(/auth login/).getBoundingClientRect();
		await expect(code.right).toBeLessThanOrEqual(box.right);
		await expectNoPageScroll();
	},
};
