import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/chatStoryKit";
import { BROKEN_IMAGE, LONG_URL, PREVIEW, SQUARE, UNBROKEN } from "./fixtures";
import { WebsitePreviewCard } from "./WebsitePreviewCard";

const meta = {
	component: WebsitePreviewCard,
	decorators: [
		(Story) => (
			<div className="w-[360px] max-w-full overflow-hidden rounded-xl border border-foreground/[0.08] bg-popover shadow-xl">
				<Story />
			</div>
		),
		paneOf(400),
	],
	args: {
		url: "https://docs.example.com/relay/backoff",
		load: { status: "ready", preview: PREVIEW },
	},
} satisfies Meta<typeof WebsitePreviewCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Banner: Story = {};

export const Thumbnail: Story = {
	args: { load: { status: "ready", preview: { ...PREVIEW, image: SQUARE } } },
};

export const TextOnly: Story = {
	args: { load: { status: "ready", preview: { ...PREVIEW, image: null } } },
};

export const NoIcon: Story = {
	args: {
		url: "https://www.example.com/",
		load: {
			status: "ready",
			preview: { ...PREVIEW, iconDataUrl: null, image: null },
		},
	},
};

export const TitleOnly: Story = {
	args: {
		load: {
			status: "ready",
			preview: {
				title: PREVIEW.title,
				description: null,
				iconDataUrl: null,
				image: null,
			},
		},
	},
};

export const Loading: Story = {
	args: { load: { status: "loading" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("status"),
		).toHaveAccessibleName("Loading link preview");
	},
};

export const Unavailable: Story = { args: { load: { status: "unavailable" } } };

export const BrokenImages: Story = {
	args: {
		load: {
			status: "ready",
			preview: {
				...PREVIEW,
				iconDataUrl: BROKEN_IMAGE,
				image: { dataUrl: BROKEN_IMAGE, width: 1200, height: 630 },
			},
		},
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(canvasElement.querySelectorAll("img")).toHaveLength(0),
		);
	},
};

export const LongTextNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		url: LONG_URL,
		load: {
			status: "ready",
			preview: {
				...PREVIEW,
				title: `${UNBROKEN} ${PREVIEW.title}`,
				description: `${UNBROKEN} ${PREVIEW.description.repeat(3)}`,
				image: SQUARE,
			},
		},
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, pane.querySelectorAll("h3, p, span, img"));
		await expectNoPageScroll(canvasElement);
	},
};
