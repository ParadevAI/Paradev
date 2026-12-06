import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { WebFetchTool } from "./web-fetch-tool";

const PAGE = `# Vitest addon

Storybook's Vitest addon turns your stories into tests. It uses Vitest's browser mode to render each story in a real browser and run its play function.

## Install

Run the following command to install and configure the addon:

  npx storybook add @storybook/addon-vitest

## Usage

Run tests from the Storybook UI, from your editor, or in CI with:

  npx vitest --project=storybook`;

const meta = {
	title: "AI Elements/WebFetchTool",
	component: WebFetchTool,
	args: {
		url: "https://storybook.js.org/docs/writing-tests/integrations/vitest-addon",
		state: "output-available",
		statusCode: 200,
		bytes: 18_432,
		content: PAGE,
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof WebFetchTool>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fetched: Story = {};

export const Expanded: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /Web Fetch/ }));
		await expect(
			await canvas.findByText(/Storybook's Vitest addon/),
		).toBeVisible();
	},
};

export const InputStreaming: Story = {
	args: {
		state: "input-streaming",
		url: undefined,
		statusCode: undefined,
		bytes: undefined,
		content: undefined,
	},
};

export const Fetching: Story = {
	args: {
		state: "input-available",
		statusCode: undefined,
		bytes: undefined,
		content: undefined,
	},
};

export const LargePage: Story = {
	args: {
		url: "https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-9.html",
		bytes: 2_411_724,
		content: undefined,
	},
};

export const NotFound: Story = {
	args: {
		url: "https://bun.sh/docs/cli/tset",
		statusCode: 404,
		bytes: undefined,
		content: undefined,
	},
};

export const NoContent: Story = {
	args: {
		url: "https://api.github.com/repos/ParadevAI/Paradev/actions/runs/123/rerun",
		statusCode: 204,
		bytes: 0,
		content: undefined,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("0 B")).toBeVisible();
		await expect(canvas.queryByText(/Error/)).toBeNull();
	},
};

export const NoStatusCode: Story = {
	args: {
		statusCode: undefined,
		content: undefined,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("18.0 KB")).toBeVisible();
		await expect(canvas.queryByText("Failed")).toBeNull();
	},
};

export const Failed: Story = {
	args: {
		state: "output-error",
		url: "https://internal.example.test/runbook",
		statusCode: undefined,
		bytes: undefined,
		content: undefined,
	},
};

export const InvalidUrl: Story = {
	args: {
		state: "output-error",
		url: "storybook docs for the vitest addon, latest version",
		statusCode: undefined,
		bytes: undefined,
		content: undefined,
	},
};
