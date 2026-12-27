import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, within } from "storybook/test";
import { WorkspacePreviewProvider } from "../../../../providers/WorkspacePreviewProvider";
import { PAGE_SLUG, PAGE_URL, READABLE_PAGE } from "../../fixtures";
import { PageCard } from "./PageCard";

const preview = { openPage: fn(), openWorkspace: fn() };

const answering =
	(answer: () => unknown): Decorator =>
	(Story) => (
		<StoryCloudTrpcProvider answers={{ "page.preview": answer }}>
			<Story />
		</StoryCloudTrpcProvider>
	);

const meta = {
	component: PageCard,
	decorators: [
		(Story) => (
			<StoryRouter>
				<WorkspacePreviewProvider value={preview}>
					<div className="w-80 bg-background p-6">
						<Story />
					</div>
				</WorkspacePreviewProvider>
			</StoryRouter>
		),
	],
	args: { slug: PAGE_SLUG, href: PAGE_URL, label: "the Lisbon plan" },
} satisfies Meta<typeof PageCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};

export const Readable: Story = {
	decorators: [answering(() => READABLE_PAGE)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const card = await canvas.findByRole("link", {
			name: /Lisbon trip: flights and hotels/,
		});
		await userEvent.click(card);
		await expect(preview.openPage).toHaveBeenCalledWith(PAGE_SLUG);
	},
};

export const CannotBeRead: Story = {
	args: { label: null },
	decorators: [answering(() => ({ status: "missing" }))],
};
