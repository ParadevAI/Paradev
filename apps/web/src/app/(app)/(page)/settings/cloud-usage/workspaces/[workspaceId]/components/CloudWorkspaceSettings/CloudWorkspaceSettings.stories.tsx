import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { freezeTime } from "@/lib/storybook/freeze-time";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import {
	answerCloudUsage,
	CHECKOUT_BOOTS,
	CHECKOUT_WORKSPACE_ID,
	CLOUD_PERIODS,
	CLOUD_USAGE_NOW,
} from "../../../../../fixtures";
import { CloudWorkspaceSettings } from "./CloudWorkspaceSettings";

const meta = {
	beforeEach: () => freezeTime(CLOUD_USAGE_NOW),
	title: "Settings/Cloud usage/Workspace",
	component: CloudWorkspaceSettings,
	args: { workspaceId: CHECKOUT_WORKSPACE_ID },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		pathname: `/settings/cloud-usage/workspaces/${CHECKOUT_WORKSPACE_ID}`,
		trpc: {
			"cloud.periods.list": CLOUD_PERIODS,
			"cloud.usage.query": answerCloudUsage,
			"cloud.boots.list": CHECKOUT_BOOTS,
		},
	}),
} satisfies Meta<typeof CloudWorkspaceSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
	parameters: webParameters({
		trpc: { "cloud.periods.list": PENDING, "cloud.usage.query": PENDING },
	}),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getAllByText("Loading...")[0],
		).toBeInTheDocument();
	},
};

export const Answered: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			(await canvas.findAllByText("checkout-retry-backoff"))[0],
		).toBeVisible();
		await expect(await canvas.findByText("Billed hours")).toBeVisible();
		await expect(
			canvas.getByText("Boots", { selector: "h2, h3" }),
		).toBeVisible();
	},
};

export const LoadError: Story = {
	parameters: webParameters({
		trpc: { "cloud.usage.query": trpcError("Usage is unavailable") },
	}),
	play: async ({ canvasElement }) => {
		await expect(
			(await within(canvasElement).findAllByText("Failed to load usage"))[0],
		).toBeVisible();
	},
};
