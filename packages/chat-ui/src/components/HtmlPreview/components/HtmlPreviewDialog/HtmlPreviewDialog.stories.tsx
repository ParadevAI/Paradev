import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { expectInside } from "../../../../utils/storyLayout";
import { previewDocument } from "../../utils/previewDocument";
import { HtmlPreviewDialog } from "./HtmlPreviewDialog";

const pageUrl = (html: string) =>
	`data:text/html;charset=utf-8,${encodeURIComponent(previewDocument(html))}`;

const STATUS_PAGE =
	pageUrl(`<style>body{font:14px system-ui;margin:24px;background:#f8fafc;color:#0f172a}</style>
<h1>Deploy status</h1><p>api healthy, relay healthy, host-service degraded</p>`);

const WIDE_PAGE =
	pageUrl(`<table style="width:1800px;border-collapse:collapse;font:14px system-ui">
<tr><th>Suite</th><th>Cold start</th><th>Warm start</th><th>P95</th><th>Result</th></tr>
<tr><td>packages/chat-ui</td><td>812 ms</td><td>104 ms</td><td>9.8 ms</td><td>pass</td></tr></table>`);

const UNBROKEN = `deploy-status-${"with-every-service-and-region-".repeat(6)}report.html`;

const meta = {
	title: "Chat/HtmlPreviewDialog",
	component: HtmlPreviewDialog,
	args: { src: STATUS_PAGE, title: "deploy-status.html", onClose: fn() },
} satisfies Meta<typeof HtmlPreviewDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dialogOf = async (name: string | RegExp) => {
	const dialog = await within(document.body).findByRole("dialog", { name });
	await waitFor(() => expect(dialog).toBeVisible());
	return dialog;
};

export const Fit: Story = {};

export const StartsZoomed: Story = {
	args: { initialZoom: 1.5 },
	play: async () => {
		const dialog = await dialogOf("deploy-status.html");
		await expect(
			within(dialog).getByRole("button", { name: /^Zoom/ }),
		).toHaveTextContent("150%");
	},
};

export const WidePage: Story = {
	args: { src: WIDE_PAGE, title: "benchmarks.html", initialZoom: 1 },
};

export const EscapeCloses: Story = {
	play: async ({ args }) => {
		await dialogOf("deploy-status.html");
		await userEvent.keyboard("{Escape}");
		await expect(args.onClose).toHaveBeenCalled();
	},
};

export const CloseButton: Story = {
	play: async ({ args }) => {
		const dialog = await dialogOf("deploy-status.html");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Close" }),
		);
		await expect(args.onClose).toHaveBeenCalled();
	},
};

export const LongTitle: Story = {
	args: { title: UNBROKEN },
	play: async () => {
		const dialog = await dialogOf(UNBROKEN);
		await expectInside(dialog, within(dialog).getAllByRole("button"));
		await expectInside(dialog, [within(dialog).getByText(UNBROKEN)]);
	},
};
