import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import { PAGE_SLUG } from "../../../../fixtures";
import { ReportPageDialog } from "./ReportPageDialog";

const meta = {
	title: "Pages/Public view/Report dialog",
	component: ReportPageDialog,
	args: { slug: PAGE_SLUG, signedIn: false },
	parameters: webParameters({
		session: null,
		trpc: { "page.report": { received: true } },
	}),
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ReportPageDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Report" }),
	);
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog);
};

const fill = async (canvasElement: HTMLElement) => {
	const dialog = await openDialog(canvasElement);
	await userEvent.click(
		dialog.getByRole("combobox", { name: "What is wrong?" }),
	);
	const option = await within(document.body).findByRole("option", {
		name: "Malware or phishing",
	});
	await waitFor(() => expect(option).toBeVisible());
	await userEvent.click(option);
	await userEvent.type(
		dialog.getByLabelText("Anything else? (optional)"),
		"The sign-in button sends you to a fake Google login page.",
	);
	return dialog;
};

const fillAndSend = async (canvasElement: HTMLElement) => {
	const dialog = await fill(canvasElement);
	await userEvent.click(dialog.getByRole("button", { name: "Send report" }));
	return dialog;
};

export const Closed: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Report" }),
		).toBeVisible();
	},
};

export const OpenSignedOut: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(dialog.getByText("Report this page")).toBeVisible();
		await expect(dialog.getByLabelText("Your email (optional)")).toBeVisible();
	},
};

export const SendWithoutReason: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await userEvent.click(dialog.getByRole("button", { name: "Send report" }));
		const reason = dialog.getByRole("combobox", { name: "What is wrong?" });
		await expect(reason).toHaveFocus();
		await expect(reason).toHaveAttribute("aria-invalid", "true");
		await expect(
			dialog.getByText("Pick a reason to send this report."),
		).toBeVisible();
		await expect(reason).toHaveAccessibleDescription(
			"Pick a reason to send this report.",
		);
	},
};

export const ReopenAfterCancel: Story = {
	play: async ({ canvasElement }) => {
		let dialog = await openDialog(canvasElement);
		await userEvent.click(dialog.getByRole("button", { name: "Send report" }));
		await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
		await waitFor(() =>
			expect(within(document.body).queryByRole("dialog")).toBeNull(),
		);
		dialog = await openDialog(canvasElement);
		await expect(
			dialog.getByRole("combobox", { name: "What is wrong?" }),
		).toHaveAttribute("aria-invalid", "false");
		await expect(
			dialog.queryByText("Pick a reason to send this report."),
		).toBeNull();
	},
};

export const OpenSignedIn: Story = {
	args: { signedIn: true },
	parameters: webParameters({ trpc: { "page.report": { received: true } } }),
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(dialog.getByText("Report this page")).toBeVisible();
		await expect(dialog.queryByLabelText("Your email (optional)")).toBeNull();
	},
};

export const ReasonList: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await userEvent.click(
			dialog.getByRole("combobox", { name: "What is wrong?" }),
		);
		const listbox = await within(document.body).findByRole("listbox");
		await waitFor(() => expect(listbox).toBeVisible());
		await expect(
			within(listbox).getByRole("option", { name: "Something else" }),
		).toBeVisible();
	},
};

export const Sending: Story = {
	parameters: webParameters({
		session: null,
		trpc: { "page.report": PENDING },
	}),
	play: async ({ canvasElement }) => {
		const dialog = await fillAndSend(canvasElement);
		await expect(
			await dialog.findByRole("button", { name: "Sending…" }),
		).toBeDisabled();
	},
};

export const Submitted: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await fill(canvasElement);
		const element = within(document.body).getByRole("dialog");
		const height = element.getBoundingClientRect().height;
		await userEvent.click(dialog.getByRole("button", { name: "Send report" }));
		const thanks = await dialog.findByText("Thanks, we got it");
		await waitFor(() => expect(thanks).toBeVisible());
		const box = element.getBoundingClientRect();
		await expect(box.height).toBe(height);
		const header = thanks.parentElement?.getBoundingClientRect();
		const close = dialog
			.getAllByRole("button", { name: "Close" })
			.map((button) => button.getBoundingClientRect())
			.sort((a, b) => b.top - a.top)[0];
		if (!header || !close) throw new Error("Thank-you layout missing");
		const above = header.top - box.top;
		const below = close.top - header.bottom;
		await expect(Math.abs(above - below)).toBeLessThan(16);
		await expect(box.bottom - close.bottom).toBeLessThan(40);
	},
};

export const ReopenAfterSubmit: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await fillAndSend(canvasElement);
		await dialog.findByText("Thanks, we got it");
		const element = within(document.body).getByRole("dialog");
		const height = element.offsetHeight;
		const footer = element.querySelector('[data-slot="dialog-footer"]');
		if (!(footer instanceof HTMLElement)) throw new Error("Footer missing");
		const closing: { thanks: boolean; height: number }[] = [];
		const sample = () => {
			if (!element.isConnected) return;
			closing.push({
				thanks: element.textContent?.includes("Thanks, we got it") ?? false,
				height: element.offsetHeight,
			});
			requestAnimationFrame(sample);
		};
		await userEvent.click(
			within(footer).getByRole("button", { name: "Close" }),
		);
		sample();
		await waitFor(() => expect(element.isConnected).toBe(false));
		await expect(closing.length).toBeGreaterThan(0);
		await expect(closing).toEqual(
			closing.map(() => ({ thanks: true, height })),
		);
		const reopened = await openDialog(canvasElement);
		await expect(reopened.getByText("Report this page")).toBeVisible();
	},
};

const failOnce = () => {
	let calls = 0;
	return () =>
		calls++ === 0
			? trpcError("Too many reports. Try again later.")
			: new Promise((resolve) =>
					setTimeout(() => resolve({ received: true }), 50),
				);
};

export const RetryAfterFailure: Story = {
	parameters: webParameters({
		session: null,
		trpc: { "page.report": failOnce() },
	}),
	play: async ({ canvasElement }) => {
		const dialog = await fill(canvasElement);
		const element = within(document.body).getByRole("dialog");
		const height = element.offsetHeight;
		await userEvent.click(dialog.getByRole("button", { name: "Send report" }));
		await dialog.findByText("Too many reports. Try again later.");
		await userEvent.click(dialog.getByRole("button", { name: "Send report" }));
		await dialog.findByText("Thanks, we got it");
		await expect(element.offsetHeight).toBe(height);
	},
};

export const Failed: Story = {
	parameters: webParameters({
		session: null,
		trpc: { "page.report": trpcError("Too many reports. Try again later.") },
	}),
	play: async ({ canvasElement }) => {
		const dialog = await fillAndSend(canvasElement);
		await expect(
			await dialog.findByText("Too many reports. Try again later."),
		).toBeVisible();
	},
};
