import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { Label } from "./label";
import { RadioGroup, RadioGroupItem } from "./radio-group";

const agents = [
	{ value: "claude", label: "Claude Code" },
	{ value: "codex", label: "Codex" },
	{ value: "gemini", label: "Gemini CLI" },
];

const meta = {
	title: "UI/RadioGroup",
	component: RadioGroup,
	args: {
		"aria-label": "Default agent",
		defaultValue: "claude",
		onValueChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<RadioGroup {...args}>
			{agents.map((agent) => (
				<div key={agent.value} className="flex items-center gap-2">
					<RadioGroupItem value={agent.value} id={`agent-${agent.value}`} />
					<Label htmlFor={`agent-${agent.value}`}>{agent.label}</Label>
				</div>
			))}
		</RadioGroup>
	),
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = {};

export const NothingSelected: Story = { args: { defaultValue: undefined } };

export const Horizontal: Story = {
	args: { orientation: "horizontal", className: "flex gap-6" },
};

const labelOpacity = (canvasElement: HTMLElement, text: string | RegExp) =>
	getComputedStyle(within(canvasElement).getByText(text)).opacity;

export const Disabled: Story = {
	args: { disabled: true },
	play: async ({ canvasElement }) => {
		for (const agent of agents) {
			await expect(labelOpacity(canvasElement, agent.label)).toBe("0.5");
		}
	},
};

export const OneItemDisabled: Story = {
	render: (args) => (
		<RadioGroup {...args}>
			{agents.map((agent) => (
				<div key={agent.value} className="flex items-center gap-2">
					<RadioGroupItem
						value={agent.value}
						id={`agent-${agent.value}`}
						disabled={agent.value === "gemini"}
					/>
					<Label htmlFor={`agent-${agent.value}`}>
						{agent.label}
						{agent.value === "gemini" && " (not installed)"}
					</Label>
				</div>
			))}
		</RadioGroup>
	),
	play: async ({ canvasElement }) => {
		await expect(labelOpacity(canvasElement, /Gemini CLI/)).toBe("0.5");
		await expect(labelOpacity(canvasElement, "Codex")).toBe("1");
	},
};

export const Invalid: Story = {
	args: { defaultValue: undefined, required: true },
	render: (args) => (
		<div className="grid gap-3">
			<RadioGroup {...args} aria-describedby="agent-error">
				{agents.map((agent) => (
					<div key={agent.value} className="flex items-center gap-2">
						<RadioGroupItem
							value={agent.value}
							id={`agent-${agent.value}`}
							aria-invalid
						/>
						<Label htmlFor={`agent-${agent.value}`}>{agent.label}</Label>
					</div>
				))}
			</RadioGroup>
			<p id="agent-error" className="text-destructive text-sm">
				Choose the agent that starts in a new workspace.
			</p>
		</div>
	),
};

export const WithDescriptions: Story = {
	args: { "aria-label": "Where to run", defaultValue: "cloud" },
	render: (args) => (
		<RadioGroup {...args}>
			<div className="flex items-start gap-3">
				<RadioGroupItem value="local" id="run-local" className="mt-0.5" />
				<div className="grid gap-1">
					<Label htmlFor="run-local">This machine</Label>
					<p className="text-muted-foreground text-sm">
						A git worktree next to your checkout. Uses your tools and keys.
					</p>
				</div>
			</div>
			<div className="flex items-start gap-3">
				<RadioGroupItem value="cloud" id="run-cloud" className="mt-0.5" />
				<div className="grid gap-1">
					<Label htmlFor="run-cloud">Cloud workspace</Label>
					<p className="text-muted-foreground text-sm">
						A fresh clone on a hosted machine. Keeps running when you close the
						laptop.
					</p>
				</div>
			</div>
		</RadioGroup>
	),
};
