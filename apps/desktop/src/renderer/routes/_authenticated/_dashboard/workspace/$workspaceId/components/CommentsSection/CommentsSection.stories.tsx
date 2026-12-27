import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { expectInsideBox } from "renderer/lib/storybook/layoutChecks";
import { expect, within } from "storybook/test";
import { CommentsSection } from "./CommentsSection";

const meta = {
	component: CommentsSection,
	args: {
		pullRequest: {
			repoFullName: "example/atlas",
			prNumber: 482,
			organizationId: "story-organization",
		},
		isLoading: false,
		comments: [
			{
				kind: "conversation",
				id: "comment-2",
				isResolved: false,
				authorLogin: "evan",
				body: "I updated the shortcut guide.",
			},
			{
				kind: "review",
				id: "comment-1",
				threadId: "thread-1",
				isResolved: false,
				authorLogin: "mira",
				path: "src/search.ts",
				line: 12,
				body: "Can we keep focus on the search box here?",
			},
		],
	},
	decorators: [
		(Story) => (
			<div data-review-frame style={{ width: 210 }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CommentsSection>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NarrowReviewActions: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const heading of [
			i18n._(msg({ message: "Review" })),
			i18n._(msg({ message: "Comments" })),
		]) {
			const label = canvas.getByText(heading);
			await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
		}
		await expect(
			canvas.getByRole("button", {
				name: i18n._(msg({ message: "Resolve all" })),
			}),
		).toBeVisible();
		await expect(
			canvas.getAllByRole("button", {
				name: i18n._(msg({ message: "Copy all" })),
			}),
		).toHaveLength(2);
		const frame = canvasElement.querySelector("[data-review-frame]");
		if (!frame) throw new Error("Missing review frame");
		expectInsideBox(frame);
	},
};
