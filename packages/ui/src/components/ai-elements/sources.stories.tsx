import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileTextIcon } from "lucide-react";
import { expect, userEvent, within } from "storybook/test";
import { Source, Sources, SourcesContent, SourcesTrigger } from "./sources";

const sources = [
	{
		href: "https://storybook.js.org/docs/writing-tests/integrations/vitest-addon",
		title: "Vitest addon | Storybook docs",
	},
	{
		href: "https://vitest.dev/guide/browser/",
		title: "Browser Mode | Vitest",
	},
	{
		href: "https://playwright.dev/docs/browsers",
		title: "Browsers | Playwright",
	},
];

const meta = {
	title: "AI Elements/Sources",
	component: Sources,
	render: () => (
		<Sources>
			<SourcesTrigger count={sources.length} />
			<SourcesContent>
				{sources.map((source) => (
					<Source href={source.href} key={source.href} title={source.title} />
				))}
			</SourcesContent>
		</Sources>
	),
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Sources>;

export default meta;
type Story = StoryObj<typeof meta>;

const open: Story["play"] = async ({ canvasElement }) => {
	const canvas = within(canvasElement);
	await userEvent.click(canvas.getByRole("button"));
	await expect((await canvas.findAllByRole("link")).length).toBeGreaterThan(0);
};

export const Collapsed: Story = {};

export const Expanded: Story = { play: open };

export const SingleSource: Story = {
	render: () => (
		<Sources>
			<SourcesTrigger count={1} />
			<SourcesContent>
				<Source href={sources[0]?.href} title={sources[0]?.title} />
			</SourcesContent>
		</Sources>
	),
	play: open,
};

export const CustomTriggerAndRows: Story = {
	render: () => (
		<Sources>
			<SourcesTrigger count={2}>
				<p className="font-medium">Read 2 pages from the Bun docs</p>
			</SourcesTrigger>
			<SourcesContent>
				<Source href="https://bun.sh/docs/cli/test">
					<FileTextIcon className="h-4 w-4" />
					<span className="font-medium">bun test</span>
					<span className="text-muted-foreground">bun.sh/docs/cli/test</span>
				</Source>
				<Source href="https://bun.sh/docs/test/mocks">
					<FileTextIcon className="h-4 w-4" />
					<span className="font-medium">Mocks</span>
					<span className="text-muted-foreground">bun.sh/docs/test/mocks</span>
				</Source>
			</SourcesContent>
		</Sources>
	),
	play: open,
};
