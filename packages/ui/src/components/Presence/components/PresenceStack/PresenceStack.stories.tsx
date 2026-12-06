import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PresenceStack } from "./PresenceStack";

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2563eb"/></svg>',
)}`;

const meta = {
	title: "Presence/Stack",
	component: PresenceStack,
	decorators: [
		(Story) => (
			<div className="flex h-[160px] w-[420px] justify-end">
				<Story />
			</div>
		),
	],
	args: {
		now: new Date("2026-09-25T12:00:00Z"),
		viewerId: "satya",
		overflowLabel: "Show everyone who opened this workspace",
		onOpenPerson: fn(),
		people: [
			{
				userId: "satya",
				name: "Satya Patel",
				image: "https://github.com/github.png",
				lastSeenAt: Date.parse("2026-09-25T11:59:00Z"),
				active: true,
			},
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
} satisfies Meta<typeof PresenceStack>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const HoveringActive: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: "Satya Patel" }),
		);
	},
};

export const HoveringWithPhoto: Story = {
	args: {
		people: meta.args.people.map((person) => ({ ...person, image: PHOTO })),
	},
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: "Satya Patel" }),
		);
		const card = await waitFor(() => {
			const content = document.body.querySelector<HTMLElement>(
				"[data-slot=hover-card-content]",
			);
			expect(content?.querySelector("img")).toBeTruthy();
			return content as HTMLElement;
		});
		await expect(within(card).queryByRole("img")).toBeNull();
		await waitFor(() =>
			expect(within(card).getByText("Satya Patel")).toBeVisible(),
		);
	},
};

export const HoveringLastSeen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: "Avi Peltz" }),
		);
	},
};

/** More people than the stack shows: the rest are behind the count. */
export const Overflow: Story = {
	args: {
		people: [
			...meta.args.people,
			{
				userId: "ines",
				name: "Ines Duarte",
				image: null,
				lastSeenAt: Date.parse("2026-09-25T09:30:00Z"),
				active: false,
			},
			{
				userId: "guest-1",
				name: "Guest 1",
				image: null,
				lastSeenAt: Date.parse("2026-09-18T12:00:00Z"),
				active: false,
			},
		],
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "+2 Show everyone who opened this workspace",
			}),
		);
		const hidden = await within(document.body).findByText("Ines Duarte");
		await waitFor(() => expect(hidden).toBeVisible());
	},
};

/** Nobody but the viewer has opened it, so there is no stack. */
export const ViewerAlone: Story = {
	args: { people: meta.args.people.slice(0, 1) },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("button")).toBeNull();
	},
};
