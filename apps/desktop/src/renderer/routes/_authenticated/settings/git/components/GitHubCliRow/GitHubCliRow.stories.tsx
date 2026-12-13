import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, within } from "storybook/test";
import { GitHubCliRow } from "./GitHubCliRow";

function ghCli(installed: boolean, authenticated: boolean) {
	return {
		electron: { "system.detectGhCli": () => ({ installed, authenticated }) },
	};
}

const meta = {
	component: GitHubCliRow,
	parameters: ghCli(true, true),
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 640 }}>
				<StoryElectronTrpcProvider answers={parameters.electron}>
					<Story />
				</StoryElectronTrpcProvider>
			</div>
		),
	],
} satisfies Meta<typeof GitHubCliRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedIn: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText(/^Signed in/)).toBeVisible();
		await expect(canvas.queryByRole("button", { name: "Connect" })).toBeNull();
	},
};

export const NotSignedIn: Story = {
	parameters: ghCli(true, false),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText(/^Not signed in/)).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Connect" })).toBeEnabled();
	},
};

export const NotInstalled: Story = {
	parameters: ghCli(false, false),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(/^Not installed/),
		).toBeVisible();
	},
};

export const Loading: Story = {
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider answers={{}}>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: "Connect" }),
		).toBeNull();
	},
};

export const NotSignedInNarrow: Story = {
	parameters: { ...ghCli(true, false), paneWidth: 268 },
	play: async ({ canvasElement }) => {
		const hint = await within(canvasElement).findByText(/^Not signed in/);
		await expect(hint.scrollWidth).toBeLessThanOrEqual(hint.clientWidth);
		await expect(
			within(canvasElement).getByRole("button", { name: "Connect" }),
		).toBeVisible();
	},
};
