import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ImageAttachment } from "@superset/chat/protocol";
import { expect, within } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	IMAGE_HOST,
	MessageRowStoryHost,
	NARROW_PANE_PX,
	Pane,
	STORY_WORKSPACE_ID,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { AttachmentRail, type RailImage } from "./AttachmentRail";

function image(path: string, alt?: string): RailImage {
	const attachment: ImageAttachment = {
		type: "image",
		path,
		mimeType: "image/svg+xml",
		...(alt ? { alt } : {}),
	};
	return { owner: "reply-1", image: attachment };
}

const TWO = [
	image("screenshots/checkout.png", "Checkout page after the fix"),
	image("screenshots/diagram.png"),
];

const MANY = Array.from({ length: 9 }, (_, index) =>
	image(
		index % 2
			? `screenshots/diagram-${index}.png`
			: `screenshots/step-${index}.png`,
	),
);

const meta = {
	component: AttachmentRail,
	args: { images: TWO },
	decorators: [
		(Story, { parameters }) => (
			<MessageRowStoryHost
				actions={{ workspaceId: STORY_WORKSPACE_ID }}
				answers={IMAGE_HOST}
			>
				<Pane width={parameters.paneWidth ?? 640}>
					<Story />
				</Pane>
			</MessageRowStoryHost>
		),
	],
} satisfies Meta<typeof AttachmentRail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TwoImages: Story = {
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", {
			name: "Preview diagram.png",
		});
	},
};

/** The same path twice shows once. */
export const DuplicatePaths: Story = {
	args: { images: [TWO[0], TWO[0], TWO[1]] as RailImage[] },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findAllByRole("button");
		await expect(within(canvasElement).getAllByRole("button")).toHaveLength(2);
	},
};

export const Empty: Story = {
	args: { images: [] },
	play: async ({ canvasElement }) => {
		await expect(storyPane(canvasElement).childElementCount).toBe(0);
	},
};

export const MixedStates: Story = {
	args: {
		images: [
			image("screenshots/checkout.png"),
			image("screenshots/too-large-scan.png"),
			image("screenshots/missing-old-build.png"),
		],
	},
};

export const ManyNarrow: Story = {
	args: { images: MANY },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findAllByRole("button");
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const ManyWide: Story = {
	args: { images: MANY },
	parameters: { paneWidth: WIDE_PANE_PX },
};
