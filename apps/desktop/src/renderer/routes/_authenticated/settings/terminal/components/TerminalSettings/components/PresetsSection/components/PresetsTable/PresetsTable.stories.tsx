import type { Meta, StoryObj } from "@storybook/react-vite";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { expect, fn, userEvent, within } from "storybook/test";
import { PresetsTable } from "./PresetsTable";

const meta = {
	component: PresetsTable,
	args: {
		presets: [
			{
				id: "dev",
				name: "Start development",
				commands: ["bun run dev"],
				cwd: "",
			},
			{ id: "test", name: "Run tests", commands: ["bun test"], cwd: "" },
		],
		isLoading: false,
		projectOptionsById: new Map(),
		presetsContainerRef: { current: null },
		onEdit: fn(),
		onLocalReorder: fn(),
		onPersistReorder: fn(),
		onToggleVisibility: fn(),
		bordered: false,
	},
	decorators: [
		(Story) => (
			<DndProvider backend={HTML5Backend}>
				<div className="divide-y divide-border overflow-hidden rounded-lg border">
					<h3 className="p-4 text-sm font-medium">Terminal scripts</h3>
					<Story />
				</div>
			</DndProvider>
		),
	],
} satisfies Meta<typeof PresetsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LastScriptFocused: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByRole("button", { name: /^Run tests/ });
		const section = row.parentElement?.parentElement;
		if (!section) throw new Error("Expected the terminal scripts section");

		const first = canvas.getByRole("button", { name: /^Start development/ });
		within(first).getByRole("button", { name: "Drag to reorder" }).focus();
		await userEvent.tab();
		await expect(row).toHaveFocus();

		const sectionStyle = getComputedStyle(section);
		const rowStyle = getComputedStyle(row);
		await expect(parseFloat(rowStyle.borderBottomRightRadius)).toBe(
			parseFloat(sectionStyle.borderBottomRightRadius) -
				parseFloat(sectionStyle.borderBottomWidth),
		);
	},
};
