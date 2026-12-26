import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PresenceOverflow } from "./PresenceOverflow";

const now = new Date("2026-09-25T12:00:00Z");

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2563eb"/></svg>',
)}`;

const meta = {
	title: "Presence/Overflow",
	component: PresenceOverflow,
	decorators: [
		(Story) => (
			<div className="flex w-[320px] justify-end bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		label: "+2",
		ariaLabel: "Show everyone who opened this workspace",
		now,
		onOpenPerson: fn(),
		people: [
			{
				userId: "kiet",
				name: "Kiet Ho",
				image: null,
				lastSeenAt: Date.parse("2026-09-25T11:55:00Z"),
				active: true,
			},
			{
				userId: "avi",
				name: "Avi Peltz",
				image: null,
				lastSeenAt: Date.parse("2026-09-24T12:00:00Z"),
				active: false,
			},
		],
	},
} satisfies Meta<typeof PresenceOverflow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const RowsWithPhotos: Story = {
	args: {
		people: [
			{
				userId: "kiet",
				name: "Kiet Ho",
				image: PHOTO,
				lastSeenAt: Date.parse("2026-09-25T11:55:00Z"),
				active: true,
			},
		],
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const body = within(document.body);
		await waitFor(() =>
			expect(
				document.body.querySelector("[data-slot=popover-content] img"),
			).not.toBeNull(),
		);
		await expect(
			body.getByRole("button", { name: /^Kiet Ho/ }),
		).toHaveAccessibleName("Kiet Ho Active");
	},
};

export const ManyPeople: Story = {
	args: {
		label: "+12",
		people: Array.from({ length: 12 }, (_, index) => ({
			userId: `person-${index}`,
			name: `Teammate ${index + 1}`,
			image: null,
			lastSeenAt: now.getTime() - index * 60 * 60 * 1000,
			active: index === 0,
		})),
	},
};
