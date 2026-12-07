import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";
import type { DesktopHandOff } from "../../utils/completeDesktopSignIn";
import { DesktopRedirect } from "./DesktopRedirect";

const handOff: DesktopHandOff = {
	url: "paradev://auth/callback?token=story-token&expiresAt=2026-12-18T15%3A30%3A00.000Z&state=desktop-state-7f3a",
};

const meta = {
	title: "Auth/Desktop/Redirect",
	component: DesktopRedirect,
	args: {
		email: "ada@example.com",
		finish: fn(async (): Promise<DesktopHandOff | null> => handOff),
	},
} satisfies Meta<typeof DesktopRedirect>;

export default meta;
type Story = StoryObj<typeof meta>;

async function clickOpen(canvasElement: HTMLElement) {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Open Paradev" }),
	);
}

export const Ready: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Finish signing in to Paradev" }),
		).toBeVisible();
		await expect(canvas.getByText(/ada@example\.com/)).toBeVisible();
		await expect(args.finish).not.toHaveBeenCalled();
	},
};

export const Opening: Story = {
	play: async ({ canvasElement, args }) => {
		await clickOpen(canvasElement);
		await expect(args.finish).toHaveBeenCalledTimes(1);
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvas.getByText("Opening Paradev…")).toBeVisible(),
		);
		await expect(
			canvas.getByRole("link", { name: "Open Paradev" }),
		).toHaveAttribute("href", handOff.url);
	},
};

export const Opened: Story = {
	play: async ({ canvasElement }) => {
		await clickOpen(canvasElement);
		await within(canvasElement).findByText("Opening Paradev…");
		window.dispatchEvent(new Event("blur"));
		const status = await within(canvasElement).findByText(
			"You can close this tab.",
		);
		await waitFor(() => expect(status).toBeVisible());
	},
};

export const NotOpened: Story = {
	beforeEach: () => {
		spyOn(document, "hasFocus").mockReturnValue(true);
	},
	play: async ({ canvasElement }) => {
		await clickOpen(canvasElement);
		await waitFor(
			() =>
				expect(
					within(canvasElement).getByText("Didn't open? Use the link below."),
				).toBeVisible(),
			{ timeout: 4000 },
		);
	},
};

export const Failed: Story = {
	args: { finish: fn(async () => null) },
	play: async ({ canvasElement }) => {
		await clickOpen(canvasElement);
		await expect(
			await within(canvasElement).findByRole("heading", {
				name: "Sign-in didn't finish",
			}),
		).toBeVisible();
	},
};

export const Retry: Story = {
	args: {
		finish: fn(async (): Promise<DesktopHandOff | null> => {
			throw new Error("network");
		}),
	},
	play: async ({ canvasElement }) => {
		await clickOpen(canvasElement);
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Something went wrong. Please try again."),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Open Paradev" }),
		).toBeEnabled();
	},
};
