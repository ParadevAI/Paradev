import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectMinWidth,
	expectNoPageScroll,
	freezeTime,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
} from "../../../../utils/chatStoryKit";
import { BROKEN_THUMBNAIL, PAGE, UNBROKEN } from "../../fixtures";
import { ChatPageCard } from "./ChatPageCard";

const meta = {
	component: ChatPageCard,
	decorators: [paneOf(560)],
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00.000Z")),
	args: { page: PAGE, onOpen: fn() },
} satisfies Meta<typeof ChatPageCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithThumbnail: Story = {};

export const NoThumbnail: Story = {
	args: { page: { ...PAGE, thumbnailUrl: null } },
};

export const NoDescription: Story = {
	args: { page: { ...PAGE, description: null } },
};

export const ThumbnailFails: Story = {
	args: { page: { ...PAGE, thumbnailUrl: BROKEN_THUMBNAIL } },
	play: async ({ canvasElement }) => {
		const card = within(canvasElement).getByRole("button");
		const height = card.getBoundingClientRect().height;
		await waitFor(() => expect(card.querySelector("img")).toBeNull());
		await expect(card.getBoundingClientRect().height).toBe(height);
	},
};

export const OpenByKeyboard: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		await expect(within(canvasElement).getByRole("button")).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onOpen).toHaveBeenCalledOnce();
	},
};

export const LongTextNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		page: {
			...PAGE,
			title: `${UNBROKEN} for the desktop app and the relay`,
			description: `${UNBROKEN} ${PAGE.description.repeat(3)}`,
		},
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const card = within(pane).getByRole("button");
		await expectInside(pane, [card]);
		await expectInside(card, card.querySelectorAll("span"));
		const title = within(card).getByText(new RegExp(UNBROKEN.slice(0, 20)), {
			selector: ".font-medium",
		});
		await expectMinWidth(title, 80);
		await expectNoPageScroll(canvasElement);
	},
};

export const Wide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
};
