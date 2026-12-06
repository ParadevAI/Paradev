import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { STORY_USER_ID } from "@/lib/storybook/fixtures";
import { webParameters } from "@/lib/storybook/story-context";
import { PAGE_ID, PAGE_TITLE, pageSrc } from "../../fixtures";
import { PageCommentsShell } from "../PageCommentsShell";
import { PageCommentsFrame } from "./PageCommentsFrame";

const meta = {
	title: "Pages/Comments frame",
	component: PageCommentsFrame,
	args: {
		pageId: PAGE_ID,
		src: pageSrc(),
		title: PAGE_TITLE,
		version: 4,
		viewerId: STORY_USER_ID,
	},
	parameters: webParameters({ trpc: { "pageComment.list": [] } }),
	decorators: [
		(Story) => (
			<PageCommentsShell
				pageId={PAGE_ID}
				version={4}
				user={{ id: STORY_USER_ID, name: "You", image: null }}
			>
				<div className="h-screen">
					<Story />
				</div>
			</PageCommentsShell>
		),
	],
} satisfies Meta<typeof PageCommentsFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const frame = within(canvasElement).getByTitle(PAGE_TITLE);
		await waitFor(() => expect(frame).toBeVisible(), { timeout: 5000 });
		await expect(frame.getBoundingClientRect().bottom).toBe(window.innerHeight);
		await expect(frame.closest(".ph-no-capture")).not.toBeNull();
	},
};
