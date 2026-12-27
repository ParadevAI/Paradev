import type { Meta, StoryObj } from "@storybook/react-vite";
import type { HostAgentConfig } from "@superset/host-service/settings";
import { HOST_AGENT_PRESETS } from "@superset/shared/host-agent-presets";
import { expectNoSqueezedText } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AgentsSettingsSidebar } from "./AgentsSettingsSidebar";

const PRESETS = HOST_AGENT_PRESETS.map((preset) => ({
	...preset,
	args: [...preset.args],
	promptArgs: [...preset.promptArgs],
	resumeArgs: [...preset.resumeArgs],
	forkArgs: [...preset.forkArgs],
	env: { ...preset.env },
}));

function config(
	presetId: string,
	label: string,
	order: number,
): HostAgentConfig {
	return {
		id: `0a1b2c3d-4e5f-4a6b-8c7d-${String(order).padStart(12, "0")}`,
		presetId,
		iconId: null,
		label,
		command: presetId,
		args: [],
		promptTransport: "argv",
		promptArgs: [],
		resumeArgs: [],
		forkArgs: [],
		env: {},
		order,
	};
}

const CONFIGS = [
	config("claude", "Claude Code", 0),
	config("codex", "Codex", 1),
	config("gemini", "Gemini", 2),
];

const meta = {
	component: AgentsSettingsSidebar,
	args: {
		configs: CONFIGS,
		presets: PRESETS,
		selectedAgentId: CONFIGS[0]?.id ?? null,
		onSelectAgent: fn(),
		onAddAgent: fn(),
		onCreateCustomAgent: fn(),
		onReorder: fn(),
		onResetToDefaults: fn(),
		isAdding: false,
		isResetting: false,
	},
	decorators: [
		(Story) => (
			<div className="flex h-[600px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AgentsSettingsSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /^Codex/ }));
		await expect(args.onSelectAgent).toHaveBeenCalledWith(CONFIGS[1]?.id);
	},
};

export const Empty: Story = {
	args: { configs: [], selectedAgentId: null },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("No agents yet."),
		).toBeVisible();
	},
};

export const FilterWithNoMatch: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			canvas.getByRole("textbox", { name: "Filter agents" }),
			"aider",
		);
		await expect(canvas.getByText('No agents match "aider".')).toBeVisible();
	},
};

export const AddAgentMenu: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Add agent" }),
		);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
		await userEvent.click(
			body.getByRole("menuitem", { name: "Custom agent…" }),
		);
		await expect(args.onCreateCustomAgent).toHaveBeenCalledOnce();
	},
};

export const Adding: Story = {
	args: { isAdding: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Add agent" }),
		).toBeDisabled();
	},
};

export const LongLabelsManyRows: Story = {
	args: {
		configs: [
			config(
				"claude",
				"Claude Code with the platform team's review and release prompts",
				0,
			),
			...Array.from({ length: 24 }, (_, index) =>
				config("codex", `Codex profile ${index + 1}`, index + 1),
			),
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const label = canvas.getByText(/platform team's review/);
		await expect(label.clientWidth).toBeGreaterThanOrEqual(120);
		await expect(
			canvas.getAllByRole("button", { name: "Drag to reorder" }),
		).toHaveLength(25);
		const sidebar = canvasElement.querySelector(".w-64");
		if (!sidebar) throw new Error("Expected the sidebar");
		await expect(sidebar.scrollWidth).toBeLessThanOrEqual(sidebar.clientWidth);
		expectNoSqueezedText(sidebar);
	},
};
