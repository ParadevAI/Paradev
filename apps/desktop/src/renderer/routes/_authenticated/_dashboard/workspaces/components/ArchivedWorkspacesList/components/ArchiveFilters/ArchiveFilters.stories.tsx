import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ALL_ARCHIVES } from "../../utils/filterArchives";
import { ArchiveFilters } from "./ArchiveFilters";

const meta = {
	component: ArchiveFilters,
	args: {
		cloudEnabled: true,
		workspaces: [
			{
				createdByUserId: "avi",
				createdByName: "Avi Chen",
				isCreatedByCurrentUser: true,
			},
			{
				createdByUserId: "lee",
				createdByName: "Lee Kim",
				isCreatedByCurrentUser: false,
			},
		],
		value: ALL_ARCHIVES,
		onClear: fn(),
		onChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="flex flex-wrap items-center gap-2 p-4">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ArchiveFilters>;

export default meta;
type Story = StoryObj<typeof meta>;

export const All: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Creator" }),
		);
		await userEvent.click(
			await within(canvasElement.ownerDocument.body).findByRole(
				"menuitemradio",
				{
					name: "Lee Kim",
				},
			),
		);
		await expect(args.onChange).toHaveBeenCalledWith({
			...ALL_ARCHIVES,
			creator: "lee",
		});
	},
};

export const Filtered: Story = {
	args: {
		value: { creator: "avi", period: "day", host: "cloud" },
		onChange: fn(),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Date range" }),
		).toHaveTextContent("Last 24 hours");
		await userEvent.click(
			canvas.getAllByRole("button", { name: "Remove filter" })[1],
		);
		await expect(args.onChange).toHaveBeenCalledWith({
			...args.value,
			period: "all",
		});
		await userEvent.click(
			canvas.getByRole("button", { name: "Clear filters" }),
		);
		await expect(args.onClear).toHaveBeenCalledOnce();
	},
};

export const LocalOnly: Story = {
	args: { cloudEnabled: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement),
			body = within(document.body);
		await userEvent.click(canvas.getByRole("button", { name: "Host" }));
		await waitFor(() =>
			expect(
				body.getByRole("menuitemradio", { name: "Other devices" }),
			).toBeVisible(),
		);
		await expect(
			body.queryByRole("menuitemradio", { name: "Cloud" }),
		).toBeNull();
	},
};
