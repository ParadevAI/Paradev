import type { Meta, StoryObj } from "@storybook/react-vite";
import { AvatarStack } from "@superset/ui/atoms/AvatarStack";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ListGroupHeader } from "./ListGroupHeader";

const meta = {
	component: ListGroupHeader,
	decorators: [
		(Story) => (
			<div className="w-[640px] bg-background p-6">
				<table className="w-full">
					<tbody>
						<Story />
					</tbody>
				</table>
			</div>
		),
	],
	args: {
		leading: <span className="size-2 rounded-full bg-amber-500" />,
		label: "In progress",
		count: 4,
		colSpan: 4,
		isCollapsed: false,
		onToggle: fn(),
	},
} satisfies Meta<typeof ListGroupHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

const PORTRAIT = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#059669"/></svg>',
)}`;

export const PersonLeading: Story = {
	args: {
		leading: (
			<AvatarStack
				people={[{ id: "u1", name: "Satya Patel", image: PORTRAIT }]}
				size={20}
			/>
		),
		label: "Satya Patel",
		count: 2,
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(canvasElement.querySelector("img")).not.toBeNull(),
		);
		await expect(
			within(canvasElement).getByRole("button", { expanded: true }),
		).toHaveAccessibleName("Satya Patel 2");
	},
};

export const Collapsed: Story = {
	args: { isCollapsed: true },
};

export const WithAction: Story = {
	args: { action: { label: "New workspace", onClick: fn() } },
	play: async ({ canvasElement }) => {
		await userEvent.tab();
		await expect(
			within(canvasElement).getByRole("button", { name: "New workspace" }),
		).toBeVisible();
	},
};

export const Empty: Story = {
	args: { label: "Done", count: 0 },
};

export const ManyItems: Story = {
	args: { count: 1284 },
};

export const LongLabel: Story = {
	args: {
		label: "Waiting on review from someone outside the organization",
	},
};
