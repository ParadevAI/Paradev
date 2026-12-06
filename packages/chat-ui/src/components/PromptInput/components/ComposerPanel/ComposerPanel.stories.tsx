import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ComposerPanel } from "./ComposerPanel";

const MCP_SERVERS = [
	["linear", "connected", "42", "https://mcp.linear.app/mcp"],
	["sentry", "connected", "17", "https://mcp.sentry.dev/mcp"],
	["notion", "needs sign-in", "0", "https://mcp.notion.com/mcp"],
	[
		"paradev",
		"connected",
		"63",
		"https://api.paradev.com/mcp/plugins/paradev/workspaces-and-automations",
	],
];

const CONTEXT_ROWS = [
	["System prompt", "3.1k"],
	["Tools", "14.8k"],
	["AGENTS.md and memory", "6.4k"],
	["Messages", "92.0k"],
	["Free", "83.7k"],
];

const meta = {
	title: "Chat/PromptInput/ComposerPanel",
	component: ComposerPanel,
	args: {
		title: "Context usage",
		onClose: fn(),
		children: (
			<dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
				{CONTEXT_ROWS.map(([label, tokens]) => (
					<div key={label} className="contents">
						<dt>{label}</dt>
						<dd className="text-right text-muted-foreground tabular-nums">
							{tokens}
						</dd>
					</div>
				))}
			</dl>
		),
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-[26rem] items-end bg-background p-8 text-sm text-foreground">
				<div className="relative mx-auto w-full max-w-2xl">
					<Story />
					<div className="rounded-2xl border border-border px-4 py-3 text-muted-foreground">
						Ask the agent to change something
					</div>
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ComposerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AboveTheComposer: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const title = canvas.getByText("Context usage");
		const composer = canvas.getByText("Ask the agent to change something");
		await expect(title).toBeVisible();
		await expect(title.getBoundingClientRect().bottom).toBeLessThan(
			composer.getBoundingClientRect().top,
		);
		await expect(
			canvas.getByRole("button", { name: "Close Context usage" }),
		).toBeVisible();
	},
};

export const OneLineOfContent: Story = {
	args: {
		title: "Feedback",
		children: <p>Thanks. Your feedback was sent to the Paradev team.</p>,
	},
};

export const WideContentScrollsSideways: Story = {
	args: {
		title: "MCP servers",
		children: (
			<table className="w-max whitespace-nowrap text-left">
				<thead className="text-muted-foreground">
					<tr>
						<th className="pr-8 pb-2 font-normal">Server</th>
						<th className="pr-8 pb-2 font-normal">Status</th>
						<th className="pr-8 pb-2 font-normal">Tools</th>
						<th className="pb-2 font-normal">URL</th>
					</tr>
				</thead>
				<tbody>
					{MCP_SERVERS.map(([name, status, tools, url]) => (
						<tr key={name}>
							<td className="py-1 pr-8 font-medium">{name}</td>
							<td className="py-1 pr-8">{status}</td>
							<td className="py-1 pr-8 tabular-nums">{tools}</td>
							<td className="py-1 font-mono text-xs">
								{url}?workspace=research-best-setup-storybook&transport=http
							</td>
						</tr>
					))}
				</tbody>
			</table>
		),
	},
	play: async ({ canvasElement }) => {
		const scroller = within(canvasElement).getByRole("table").parentElement;
		if (!scroller) throw new Error("The panel has no content container");
		await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
	},
};

export const Closed: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Close Context usage",
			}),
		);
		await expect(args.onClose).toHaveBeenCalledTimes(1);
	},
};
