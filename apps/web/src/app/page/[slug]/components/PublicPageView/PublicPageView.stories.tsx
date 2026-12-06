import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PAGE_ID, PAGE_SLUG, PAGE_TITLE, pageSrc } from "../../fixtures";
import { PublicPageView } from "./PublicPageView";

const meta = {
	title: "Pages/Public view",
	component: PublicPageView,
	args: {
		pageId: PAGE_ID,
		title: PAGE_TITLE,
		viewUrl: pageSrc(),
		version: 4,
		slug: PAGE_SLUG,
		signedIn: false,
	},
	parameters: webParameters({ session: null }),
} satisfies Meta<typeof PublicPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(PAGE_TITLE)).toBeVisible();
		const frame = canvas.getByTitle(PAGE_TITLE);
		await waitFor(() => expect(frame).toBeVisible(), { timeout: 5000 });
		await expect(canvas.getByRole("link", { name: "Sign in" })).toHaveAttribute(
			"href",
			`/sign-in?redirect=%2Fpage%2F${PAGE_SLUG}`,
		);
		await expect(canvas.getByRole("button", { name: "Report" })).toBeVisible();
		await expect(
			canvas.getByText(
				"This page was published by a Paradev user. Its contents are unverified.",
			),
		).toBeVisible();
	},
};

export const SignedInOutsider: Story = {
	args: { signedIn: true },
	parameters: webParameters({}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("link", { name: "Open in Paradev" }),
		).toBeVisible();
		await expect(canvas.queryByRole("link", { name: "Sign in" })).toBeNull();
	},
};

export const LongTitle: Story = {
	args: {
		title:
			"Q4 onboarding funnel review for Northwind Labs, with the repository step broken out by plan tier, identity provider and team size",
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/broken out by plan tier/),
		).toBeVisible();
	},
};
