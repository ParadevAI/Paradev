import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyIcon } from "lucide-react";
import type { BundledLanguage } from "shiki";
import { expect, fn, waitFor, within } from "storybook/test";
import { CodeBlock, CodeBlockCopyButton } from "./code-block";

const DEBOUNCE_TS = `export function debounce<Args extends unknown[]>(
	callback: (...args: Args) => void,
	delayMs: number,
) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return (...args: Args) => {
		clearTimeout(timer);
		timer = setTimeout(() => callback(...args), delayMs);
	};
}`;

const WORKFLOW_YAML = `name: Stories
on:
  push:
    branches: [main]
  pull_request:
jobs:
  stories:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
      - run: bun install --frozen-lockfile
      - run: bun run test:stories`;

const LONG_LINE_JSON = `{
	"name": "@acme/desktop",
	"scripts": {
		"dev": "cross-env NODE_ENV=development electron-vite dev --watch --outDir=dist-electron --sourcemap --inspect=9229 --remote-debugging-port=9333",
		"typecheck": "tsc --noEmit"
	}
}`;

const meta = {
	title: "AI Elements/CodeBlock",
	component: CodeBlock,
	args: {
		code: DEBOUNCE_TS,
		language: "typescript",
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
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(canvasElement.querySelectorAll("pre")).toHaveLength(2),
		);
	},
} satisfies Meta<typeof CodeBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithLineNumbers: Story = {
	args: { showLineNumbers: true },
};

export const PartialFile: Story = {
	args: { showLineNumbers: true, startLine: 128 },
};

export const WithCopyButton: Story = {
	args: {
		children: <CodeBlockCopyButton onCopy={fn()} onError={fn()} />,
	},
};

export const CopyButtonWithIcon: Story = {
	args: {
		children: (
			<CodeBlockCopyButton>
				<CopyIcon className="size-3.5" />
			</CodeBlockCopyButton>
		),
	},
	play: async (context) => {
		await meta.play?.(context);
		await expect(
			within(context.canvasElement).getByRole("button"),
		).toHaveAccessibleName("Copy code");
	},
};

export const Uncolored: Story = {
	args: { colorize: false, showLineNumbers: true },
};

export const Yaml: Story = {
	args: { code: WORKFLOW_YAML, language: "yaml" },
};

export const LongLines: Story = {
	args: { code: LONG_LINE_JSON, language: "json" },
};

export const UnknownLanguage: Story = {
	args: {
		code: "FROM oven/bun:1.3 AS build\nWORKDIR /app\nCOPY . .\nRUN bun install --frozen-lockfile",
		language: "containerfile" as BundledLanguage,
	},
};
