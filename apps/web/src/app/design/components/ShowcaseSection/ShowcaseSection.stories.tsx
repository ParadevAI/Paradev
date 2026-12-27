import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@superset/ui/badge";
import { expect, within } from "storybook/test";
import { ComponentCard } from "../ComponentCard";
import { ShowcaseSection } from "./ShowcaseSection";

const meta = {
	title: "Design/Showcase section",
	component: ShowcaseSection,
	args: {
		id: "data",
		index: "07",
		title: "Data display",
		description: "Badges, avatars, cards, tables, and lists",
		children: (
			<>
				<ComponentCard title="Badge" importPath="@superset/ui/badge">
					<Badge>Default</Badge>
					<Badge variant="secondary">Secondary</Badge>
					<Badge variant="box">Box</Badge>
				</ComponentCard>
				<ComponentCard title="Status" importPath="@superset/ui/badge">
					<Badge variant="outline">Running</Badge>
					<Badge variant="destructive">Failed</Badge>
				</ComponentCard>
			</>
		),
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ShowcaseSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { level: 2, name: "Data display" }),
		).toBeVisible();
		await expect(canvas.getByText("07")).toBeVisible();
	},
};
