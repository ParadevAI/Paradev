import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { Chip } from "./Chip";

const LINEAR_ICON =
	"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='4' fill='%235E6AD2'/%3E%3Cpath d='M4 9.5 6.5 12 12 5' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";

const meta = {
	title: "Chat/Chip",
	component: Chip,
	args: {
		chip: {
			label: "PromptInput.tsx",
			serialized:
				"@packages/chat-ui/src/components/PromptInput/PromptInput.tsx",
		},
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 pt-24 text-sm text-foreground">
				<p className="max-w-xs leading-relaxed">
					Move the paste handler out of <Story /> and keep the tests green.
				</p>
			</div>
		),
	],
} satisfies Meta<typeof Chip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FileMention: Story = { args: { mention: true } };

export const Selected: Story = {
	args: { selected: true },
};

export const BrandColorAndIcon: Story = {
	args: {
		chip: {
			label: "Linear",
			serialized: "@linear",
			brandColor: "#5E6AD2",
			iconUrl: LINEAR_ICON,
		},
	},
};

export const SkillWithDescription: Story = {
	args: {
		chip: {
			label: "db-migrations",
			serialized: "/db-migrations",
			brandColor: "#2563EB",
			description:
				"Create a database migration with Drizzle on a fresh Neon branch, and check it is safe to run against production under load.",
		},
	},
};

export const TooltipOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByText("PromptInput.tsx"));
		const tooltip = await within(document.body).findByRole("tooltip");
		await expect(tooltip).toHaveTextContent(
			"@packages/chat-ui/src/components/PromptInput/PromptInput.tsx",
		);
	},
};

export const NoTooltip: Story = {
	args: { tooltip: false },
};

export const LongLabelWraps: Story = {
	args: {
		chip: {
			label:
				"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/ChatSession.tsx",
			serialized:
				"@apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/ChatSession.tsx",
			iconUrl: LINEAR_ICON,
		},
		tooltip: false,
	},
};
