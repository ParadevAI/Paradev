import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { STORY_NOW, STORY_SESSION } from "@/lib/storybook/fixtures";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import AccountPendingDeletionPage from "./page";

const DAY_MS = 24 * 60 * 60 * 1000;

function sessionDeletionRequested(daysAgo: number) {
	return {
		...STORY_SESSION,
		user: {
			...STORY_SESSION.user,
			deletionRequestedAt: new Date(STORY_NOW.getTime() - daysAgo * DAY_MS),
		},
	};
}

function startClockAtStoryNow() {
	const realNow = Date.now;
	const offset = STORY_NOW.getTime() - realNow();
	Date.now = () => realNow() + offset;
	return () => {
		Date.now = realNow;
	};
}

const meta = {
	title: "Account/Pending deletion page",
	component: AccountPendingDeletionPage,
	beforeEach: startClockAtStoryNow,
	parameters: webParameters({ session: sessionDeletionRequested(4.5) }),
} satisfies Meta<typeof AccountPendingDeletionPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DaysRemaining: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Account pending deletion")).toBeVisible();
		await expect(
			canvas.getByText(/will be permanently deleted in 26 days/),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Reactivate my account" }),
		).toBeEnabled();
	},
};

export const Narrow: Story = {
	globals: { viewport: { value: "mobile1", isRotated: false } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const page = canvasElement.ownerDocument.documentElement;
		await expect(
			canvas.getByRole("button", { name: "Sign out" }),
		).toBeVisible();
		await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
	},
};

export const DeletionDue: Story = {
	parameters: webParameters({ session: sessionDeletionRequested(31) }),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/will be permanently deleted soon/),
		).toBeVisible();
	},
};

export const Reactivating: Story = {
	parameters: webParameters({
		session: sessionDeletionRequested(4.5),
		trpc: { "user.reactivateAccount": PENDING },
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Reactivate my account" }),
		);
		await expect(
			await canvas.findByRole("button", { name: "Reactivating…" }),
		).toBeDisabled();
	},
};

export const ReactivateFailed: Story = {
	parameters: webParameters({
		session: sessionDeletionRequested(4.5),
		trpc: {
			"user.reactivateAccount": trpcError(
				"We could not reactivate your account. Contact support.",
			),
		},
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Reactivate my account" }),
		);
		await expect(
			await canvas.findByText(
				"We could not reactivate your account. Contact support.",
			),
		).toBeVisible();
	},
};
