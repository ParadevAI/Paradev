import type { Meta, StoryObj } from "@storybook/react-vite";
import type {
	PagePresenceViewer,
	PresenceVisitor,
} from "@superset/shared/page-presence";
import { expect, fn, within } from "storybook/test";
import { PagePresenceStackView } from "./PagePresenceStackView";

const VISITORS: PresenceVisitor[] = [
	{
		userId: "satya",
		name: "Satya Patel",
		image: null,
		lastSeenAt: Date.parse("2026-09-25T11:59:00Z"),
		active: true,
	},
	{
		userId: "kiet",
		name: "Kiet Ho",
		image: null,
		lastSeenAt: Date.parse("2026-09-25T11:40:00Z"),
		active: false,
	},
];

const viewer = (
	key: string,
	name: string,
	guestNumber: number | null = null,
): PagePresenceViewer => ({
	id: key,
	key,
	name,
	image: null,
	guest: guestNumber !== null,
	guestNumber,
	color: 0,
});

const meta = {
	title: "Presence/Page stack",
	component: PagePresenceStackView,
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
		visitors: VISITORS,
		viewers: [viewer("satya", "Satya Patel")],
		onOpenPerson: fn(),
	},
} satisfies Meta<typeof PagePresenceStackView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Signed-in people who opened the page. */
export const Visitors: Story = {};

/** Guests here now join the stack with a numbered name. */
export const WithGuests: Story = {
	args: {
		viewers: [
			viewer("satya", "Satya Patel"),
			viewer("guest-a", "", 1),
			viewer("guest-b", "", 2),
		],
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Guest 1" }),
		).toBeVisible();
	},
};

/** A guest gets no visitor list, so the people here now make the stack. */
export const SeenByGuest: Story = {
	args: {
		viewerId: undefined,
		visitors: [],
		viewers: [viewer("satya", "Satya Patel"), viewer("ines", "Ines Duarte")],
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Ines Duarte" }),
		).toBeVisible();
	},
};

/** Only the viewer has opened it, so there is no stack. */
export const ViewerAlone: Story = {
	args: { visitors: VISITORS.slice(0, 1) },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("button")).toBeNull();
	},
};
