import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, userEvent, within } from "storybook/test";
import { OpenCodeGoAccount } from "./OpenCodeGoAccount";

const CONNECTED = {
	agent: "opencode",
	kind: "api_key",
	baseUrl: null,
	provider: null,
	accountLabel: null,
	lastValidatedAt: new Date("2026-12-20T10:00:00.000Z"),
	updatedAt: new Date("2026-12-20T10:00:00.000Z"),
};

const meta = {
	component: OpenCodeGoAccount,
	parameters: { cloud: {} satisfies StoryCloudAnswers },
	decorators: [
		(Story, { parameters }) => (
			<StoryCloudTrpcProvider answers={parameters.cloud as StoryCloudAnswers}>
				<div className="w-[680px] p-4">
					<Story />
				</div>
			</StoryCloudTrpcProvider>
		),
	],
} satisfies Meta<typeof OpenCodeGoAccount>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
	parameters: {
		cloud: {
			"agentCredential.list": () => [],
		} satisfies StoryCloudAnswers,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("OpenCode Go");
		const input = canvas.getByLabelText("Key");
		await expect(
			canvas.getByRole("button", { name: "Add key" }),
		).toBeDisabled();
		await userEvent.type(input, "sk-opencode-go-test");
		await expect(canvas.getByRole("button", { name: "Add key" })).toBeEnabled();
	},
};

export const Connected: Story = {
	parameters: {
		cloud: {
			"agentCredential.list": () => [CONNECTED],
		} satisfies StoryCloudAnswers,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Connected");
		await expect(canvas.getByRole("button", { name: "Remove" })).toBeVisible();
	},
};

export const Loading: Story = {
	play: async ({ canvasElement }) => {
		await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);
		await expect(
			canvasElement.querySelector('[data-slot="skeleton"]'),
		).not.toBeNull();
		await expect(
			within(canvasElement).queryByRole("button", { name: "Add key" }),
		).toBeNull();
	},
};

export const ListFailed: Story = {
	parameters: {
		cloud: {
			"agentCredential.list": () => {
				throw new Error("Couldn't reach Paradev.");
			},
		} satisfies StoryCloudAnswers,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Couldn't reach Paradev."),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled();
	},
};

export const Saving: Story = {
	parameters: {
		cloud: {
			"agentCredential.list": () => [],
		} satisfies StoryCloudAnswers,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const input = await canvas.findByLabelText("Key");
		await userEvent.type(input, "sk-opencode-go-test{Enter}");
		await expect(
			await canvas.findByRole("button", { name: "Saving…" }),
		).toBeDisabled();
		await expect(input).toHaveAttribute("readonly");
		await expect(input).toHaveFocus();
	},
};

export const SaveFailed: Story = {
	parameters: {
		cloud: {
			"agentCredential.list": () => [],
			"agentCredential.set": () => {
				throw new Error("OpenCode rejected this API key.");
			},
		} satisfies StoryCloudAnswers,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			await canvas.findByLabelText("Key"),
			"sk-opencode-go-bad",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Add key" }));
		const alert = await canvas.findByRole("alert");
		await expect(alert).toHaveTextContent("OpenCode rejected this API key.");
		const input = canvas.getByLabelText("Key");
		await expect(input).toHaveAttribute("aria-invalid", "true");
		await expect(input).toHaveAttribute("aria-describedby", alert.id);
		await userEvent.type(input, "x");
		await expect(canvas.queryByRole("alert")).toBeNull();
		await expect(input).not.toHaveAttribute("aria-invalid");
		await expect(input).not.toHaveAttribute("aria-describedby");
	},
};
