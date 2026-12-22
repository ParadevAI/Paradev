import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { WebSearchTool } from "./web-search-tool";

const results = [
	{
		title: "Vitest addon | Storybook docs",
		url: "https://storybook.js.org/docs/writing-tests/integrations/vitest-addon",
	},
	{
		title: "Browser Mode | Guide | Vitest",
		url: "https://vitest.dev/guide/browser/",
	},
	{
		title: "Component testing with Storybook and Vitest browser mode",
		url: "https://storybook.js.org/blog/component-test-with-storybook-and-vitest/",
	},
];

const manyResults = [
	...results,
	{
		title: "Browsers | Playwright",
		url: "https://playwright.dev/docs/browsers",
	},
	{
		title: "Interaction tests | Storybook docs",
		url: "https://storybook.js.org/docs/writing-tests/interaction-testing",
	},
	{
		title: "Play function | Storybook docs",
		url: "https://storybook.js.org/docs/writing-stories/play-function",
	},
	{
		title: "Test projects | Guide | Vitest",
		url: "https://vitest.dev/guide/projects",
	},
	{
		title:
			"How we cut our component test suite from four minutes to ten seconds by moving every story into Vitest browser mode",
		url: "https://engineering.example.test/blog/2026/story-tests-in-vitest-browser-mode-a-long-post-mortem",
	},
];

const meta = {
	title: "AI Elements/WebSearchTool",
	component: WebSearchTool,
	args: {
		query: "storybook vitest addon browser mode setup",
		results,
		state: "output-available",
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
} satisfies Meta<typeof WebSearchTool>;

export default meta;
type Story = StoryObj<typeof meta>;

const expand: Story["play"] = async ({ canvasElement }) => {
	const canvas = within(canvasElement);
	await userEvent.click(canvas.getByRole("button", { name: /Web Search/ }));
	await expect((await canvas.findAllByRole("link")).length).toBeGreaterThan(0);
};

export const Collapsed: Story = {};

export const Expanded: Story = { play: expand };

export const InputStreaming: Story = {
	args: { state: "input-streaming", query: undefined, results: [] },
};

export const Searching: Story = {
	args: { state: "input-available", results: [] },
};

export const NoResults: Story = {
	args: {
		query: '"animation-guard-allow" site:stackoverflow.com',
		results: [],
	},
};

export const Failed: Story = {
	args: { state: "output-error", results: [] },
};

export const ManyResultsScroll: Story = {
	args: { results: manyResults },
	play: expand,
};
