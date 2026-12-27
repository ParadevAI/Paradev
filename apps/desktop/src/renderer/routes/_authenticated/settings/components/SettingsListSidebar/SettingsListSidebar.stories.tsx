import type { Meta, StoryObj } from "@storybook/react-vite";
import { HiPlus } from "react-icons/hi2";
import { expect, userEvent, within } from "storybook/test";
import {
	type SettingsListGroup,
	SettingsListSidebar,
	settingsListItemClass,
} from "./SettingsListSidebar";

interface AgentRow {
	id: string;
	name: string;
}

const BUILT_IN: SettingsListGroup<AgentRow> = {
	id: "built-in",
	title: "Built-in",
	rows: [
		{ id: "claude", name: "Claude Code" },
		{ id: "codex", name: "Codex" },
		{ id: "gemini", name: "Gemini CLI" },
	],
};

const CUSTOM: SettingsListGroup<AgentRow> = {
	id: "custom",
	title: "Custom",
	rows: [{ id: "reviewer", name: "Release notes reviewer" }],
};

function renderRow(row: AgentRow) {
	return (
		<button
			type="button"
			title={row.name}
			className={settingsListItemClass(row.id === "claude", "w-full min-w-0")}
		>
			<span className="truncate">{row.name}</span>
		</button>
	);
}

const meta = {
	component: SettingsListSidebar<AgentRow>,
	args: {
		searchPlaceholder: "Filter agents",
		searchAriaLabel: "Filter agents",
		groups: [BUILT_IN, CUSTOM],
		filterRow: (row: AgentRow, query: string) =>
			row.name.toLowerCase().includes(query.toLowerCase()),
		getRowKey: (row: AgentRow) => row.id,
		renderRow,
		emptyLabel: "No agents yet",
		noMatchLabel: (query: string) => `No agents match "${query}"`,
	},
	decorators: [
		(Story) => (
			<div className="flex h-[480px] rounded-lg border">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SettingsListSidebar<AgentRow>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Grouped: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Built-in" }),
		).toBeVisible();
		await expect(canvas.getByRole("heading", { name: "Custom" })).toBeVisible();
	},
};

export const SingleGroupHidesHeader: Story = {
	args: { groups: [BUILT_IN] },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("heading")).toBeNull();
	},
};

export const Filtered: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByLabelText("Filter agents"), "co");
		await expect(
			canvas.getByRole("button", { name: "Claude Code" }),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Codex" })).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Gemini CLI" }),
		).toBeNull();
		await expect(canvas.queryByRole("heading")).toBeNull();
	},
};

export const NoMatch: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByLabelText("Filter agents"), "  zed  ");
		await expect(canvas.getByText('No agents match "zed"')).toBeVisible();
	},
};

export const Empty: Story = {
	args: {
		groups: [
			{ ...BUILT_IN, rows: [] },
			{ ...CUSTOM, rows: [] },
		],
		hideFilterWhenEmpty: true,
		listHeader: (
			<button
				type="button"
				className={settingsListItemClass(false, "w-full gap-2")}
			>
				<HiPlus className="size-4" />
				Add agent
			</button>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("No agents yet")).toBeVisible();
		await expect(canvas.queryByLabelText("Filter agents")).toBeNull();
	},
};

export const ManyLongRows: Story = {
	args: {
		groups: [
			{
				id: "custom",
				title: "Custom",
				rows: Array.from({ length: 40 }, (_, index) => ({
					id: `agent-${index}`,
					name: `Release notes reviewer for the paradev-desktop-electron-renderer package ${index + 1}`,
				})),
			},
		],
	},
	play: async ({ canvasElement }) => {
		const sidebar = canvasElement.querySelector(".overflow-y-auto");
		if (!sidebar) throw new Error("Expected the sidebar");
		await expect(sidebar.scrollHeight).toBeGreaterThan(sidebar.clientHeight);
		await expect(sidebar.scrollWidth).toBeLessThanOrEqual(sidebar.clientWidth);
	},
};
