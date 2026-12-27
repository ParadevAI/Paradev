import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, waitFor, within } from "storybook/test";
import { ConnectionsSettings } from "./ConnectionsSettings";

const connected = {
	available: true,
	connection: { login: "maya-chen", name: "Maya Chen" },
};

const meta = {
	component: ConnectionsSettings,
	parameters: {
		cloud: {
			"githubUser.get": () => connected,
		} satisfies StoryCloudAnswers,
	},
	decorators: [
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider
				answers={
					parameters.cloudPending ? {} : (parameters.cloud as StoryCloudAnswers)
				}
			>
				<Story />
			</StoryCloudTrpcProvider>
		),
	],
} satisfies Meta<typeof ConnectionsSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Disconnect" }),
		).toBeEnabled();
		await expect(canvasElement).toHaveTextContent("@maya-chen");
	},
};

export const NotConnected: Story = {
	parameters: {
		cloud: {
			"githubUser.get": () => ({ available: true, connection: null }),
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", { name: "Connect" }),
		).toBeEnabled();
	},
};

export const NotAvailableOnServer: Story = {
	parameters: {
		cloud: {
			"githubUser.get": () => ({ available: false, connection: null }),
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Not available on this server");
		await expect(
			canvas.getByRole("button", { name: "Connect" }),
		).toBeDisabled();
	},
};

export const Loading: Story = {
	parameters: { cloudPending: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Connect" }),
		).toBeDisabled();
	},
};

export const LoadFailed: Story = {
	parameters: {
		cloud: {
			"githubUser.get": () => {
				throw new Error("Paradev could not reach the server.");
			},
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Could not load your GitHub connection");
		await expect(
			canvas.getByRole("button", { name: "Connect" }),
		).toBeDisabled();
	},
};

export const LongLoginNarrow: Story = {
	parameters: {
		cloud: {
			"githubUser.get": () => ({
				available: true,
				connection: {
					login: "maximilian-alexander-featherstonehaugh-engineering",
					name: "Maximilian Alexander Featherstonehaugh",
				},
			}),
		},
	},
	decorators: [
		(Story) => (
			<div className="w-[360px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const button = await within(canvasElement).findByRole("button", {
			name: "Disconnect",
		});
		const row = button.parentElement;
		if (!row) throw new Error("Expected the GitHub row");
		await waitFor(() =>
			expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
				row.getBoundingClientRect().right,
			),
		);
		expectSoundLayout(row);
	},
};
