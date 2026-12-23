import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { expect, within } from "storybook/test";
import { ComponentCard } from "./ComponentCard";

const meta = {
	title: "Design/Component card",
	component: ComponentCard,
	args: {
		title: "Button — variants",
		importPath: "@superset/ui/button",
		description: "default · secondary · outline",
		children: (
			<>
				<Button>Default</Button>
				<Button variant="secondary">Secondary</Button>
				<Button variant="outline">Outline</Button>
			</>
		),
	},
	decorators: [
		(Story) => (
			<div className="grid max-w-4xl grid-cols-1 gap-4 p-6 md:grid-cols-2">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ComponentCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "@superset/ui/button",
			}),
		).toHaveAttribute("title", "Copy import path");
	},
};

export const SourcePath: Story = {
	args: {
		title: "Desktop renderer",
		importPath: "apps/desktop/src/renderer/components/*",
		copyable: false,
		description: "Electron-coupled, so referenced rather than rendered",
		children: <Badge variant="box">12×</Badge>,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByTitle("Source path (not an import)"),
		).toHaveTextContent("apps/desktop/src/renderer/components/*");
		await expect(canvas.queryByRole("button")).toBeNull();
	},
};

export const WideBleed: Story = {
	args: {
		title: "Table",
		importPath: "@superset/ui/table",
		description: undefined,
		span: true,
		bleed: true,
		children: (
			<div className="border-b px-4 py-3 font-mono text-xs text-muted-foreground">
				component-showcase · Claude · Running
			</div>
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("component-showcase · Claude · Running"),
		).toBeVisible();
	},
};
