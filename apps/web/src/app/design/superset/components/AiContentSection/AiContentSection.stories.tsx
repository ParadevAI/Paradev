import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { AiContentSection } from "./AiContentSection";

const meta = {
	title: "Design/AI content section",
	component: AiContentSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AiContentSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("tooltip-refactor.diff")).toBeVisible();
		await waitFor(() =>
			expect(
				canvas
					.getAllByText("useAgentSession", { exact: false })
					.some((element) => element.checkVisibility()),
			).toBe(true),
		);
	},
};

export const SourcesExpanded: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /Used 3 sources/ }),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("link", { name: /Radix Tooltip docs/ }),
			).toBeVisible(),
		);
	},
};

export const ContextUsageOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: /%/ }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByText(
					"87.4K of 200K tokens used in this session.",
				),
			).toBeVisible(),
		);
	},
};

export const CitationOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByText("www.radix-ui.com"));
		await waitFor(() =>
			expect(within(document.body).getByText("Radix Primitives")).toBeVisible(),
		);
	},
};
