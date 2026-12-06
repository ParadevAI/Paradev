import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { type ExternalWorktreeSource, SOURCE_NAMES } from "../../constants";
import { ToolIcon } from "./ToolIcon";

const meta = {
	component: ToolIcon,
	args: { source: "conductor" },
} satisfies Meta<typeof ToolIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithLogo: Story = {
	play: async ({ canvasElement }) => {
		const logo = canvasElement.querySelector("img");
		await expect(logo).toHaveClass("size-6");
		await expect(logo?.getAttribute("src")).toMatch(/conductor/);
	},
};

export const LetterFallback: Story = {
	args: { source: "claude-squad" },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.querySelector("img")).toBeNull();
		await expect(within(canvasElement).getByText("C")).toBeVisible();
	},
};

export const Small: Story = {
	args: { source: "cursor", className: "size-4 rounded-[4px] text-[8px]" },
	play: async ({ canvasElement }) => {
		const logo = canvasElement.querySelector("img") as HTMLImageElement;
		await expect(logo.getBoundingClientRect().width).toBe(16);
	},
};

const ALL_SOURCES = Object.keys(SOURCE_NAMES) as ExternalWorktreeSource[];

export const EveryTool: Story = {
	render: () => (
		<ul className="flex flex-col gap-2">
			{ALL_SOURCES.map((source) => (
				<li key={source} className="flex items-center gap-3 text-sm">
					<ToolIcon source={source} />
					{SOURCE_NAMES[source]}
				</li>
			))}
		</ul>
	),
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getAllByRole("listitem")).toHaveLength(
			ALL_SOURCES.length,
		);
	},
};
