import type { Meta, StoryObj } from "@storybook/react-vite";
import { HTML_PREVIEW_POINTER_DOWN } from "@superset/shared/html-preview";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { HtmlPreviewDialog } from "./components/HtmlPreviewDialog";
import { ZoomMenu } from "./components/ZoomMenu";
import { HtmlPreviewFrame } from "./HtmlPreviewFrame";
import { previewDocument } from "./utils/previewDocument";
import type { PreviewZoom } from "./utils/previewZoom";

const pageUrl = (html: string) =>
	`data:text/html;charset=utf-8,${encodeURIComponent(previewDocument(html))}`;

const PAGE_STYLE = `<style>
	body { margin: 0; padding: 24px; font: 14px/1.5 system-ui, sans-serif; color: #0f172a; background: #f8fafc; }
	h1 { margin: 0 0 4px; font-size: 18px; }
	p { margin: 0 0 16px; color: #475569; }
	.card { padding: 16px; border: 1px solid #e2e8f0; border-radius: 12px; background: white; }
	.row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f1f5f9; }
	.ok { color: #15803d; } .bad { color: #b91c1c; }
	table { border-collapse: collapse; } th, td { padding: 6px 14px; border: 1px solid #e2e8f0; text-align: left; white-space: nowrap; }
</style>`;

const DEPLOY_STATUS = pageUrl(`${PAGE_STYLE}
<h1>Deploy status</h1>
<p>main at 9e9e47c, rendered by an inline script</p>
<div class="card" id="services"></div>
<script>
	const services = [["api", "healthy"], ["relay", "healthy"], ["host-service", "degraded"], ["web", "healthy"]];
	document.getElementById("services").innerHTML = services
		.map(([name, state]) => '<div class="row"><span>' + name + '</span><span class="' + (state === "healthy" ? "ok" : "bad") + '">' + state + "</span></div>")
		.join("");
</script>`);

const CHANGELOG = pageUrl(`${PAGE_STYLE}
<h1>Changelog draft</h1>
<p>Twelve releases, taller than the frame allows</p>
${Array.from(
	{ length: 12 },
	(_, index) =>
		`<div class="card" style="margin-bottom:12px"><strong>v1.${24 - index}.0</strong><div>Cloud workspaces restart faster, and the terminal keeps its scrollback after a reconnect.</div></div>`,
).join("")}`);

const WIDE_TABLE = pageUrl(`${PAGE_STYLE}
<h1>Benchmark matrix</h1>
<p>A table that asks for 1400 pixels</p>
<table style="width:1400px">
	<tr><th>Suite</th><th>Runner</th><th>Cold start</th><th>Warm start</th><th>P50</th><th>P95</th><th>P99</th><th>Memory</th><th>Result</th></tr>
	<tr><td>packages/chat-ui</td><td>bun 1.3.4</td><td>812 ms</td><td>104 ms</td><td>3.1 ms</td><td>9.8 ms</td><td>21 ms</td><td>182 MB</td><td class="ok">pass</td></tr>
	<tr><td>packages/host-service</td><td>node 24.2</td><td>1 940 ms</td><td>377 ms</td><td>11 ms</td><td>48 ms</td><td>130 ms</td><td>411 MB</td><td class="ok">pass</td></tr>
	<tr><td>apps/desktop</td><td>bun 1.3.4</td><td>2 310 ms</td><td>498 ms</td><td>7.4 ms</td><td>36 ms</td><td>212 ms</td><td>655 MB</td><td class="bad">2 failed</td></tr>
</table>`);

const frameOf = (canvasElement: HTMLElement, title: string) =>
	within(canvasElement).getByTitle<HTMLIFrameElement>(title);

const scaleOf = (frame: HTMLIFrameElement) =>
	Number(/scale\(([\d.]+)\)/.exec(frame.style.transform)?.[1]);

const meta = {
	title: "Chat/HtmlPreview",
	component: HtmlPreviewFrame,
	args: {
		src: DEPLOY_STATUS,
		title: "deploy-status.html",
		zoom: "fit",
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl overflow-hidden rounded-lg border border-border">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof HtmlPreviewFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FilePreview: Story = {
	args: { fill: true, zoom: 1, onFramePointerDown: fn() },
	decorators: [
		(Story) => (
			<div className="h-80">
				<Story />
			</div>
		),
	],
	play: async ({ args, canvasElement }) => {
		const frame = frameOf(canvasElement, "deploy-status.html");
		const connect = (source: Window | null, ports: MessagePort[]) =>
			window.dispatchEvent(
				new MessageEvent("message", {
					source,
					ports,
					data: HTML_PREVIEW_POINTER_DOWN,
				}),
			);
		const listener = new MessageChannel();
		const other = new MessageChannel();
		frame.focus();
		connect(window, [other.port2]);
		connect(frame.contentWindow, [listener.port2]);
		connect(frame.contentWindow, []);
		connect(frame.contentWindow, [other.port2]);
		const press = () => new MessageEvent("message", { data: "pointerdown" });
		other.port2.dispatchEvent(press());
		await expect(args.onFramePointerDown).not.toHaveBeenCalled();
		listener.port1.postMessage("pointerdown");
		await waitFor(() =>
			expect(args.onFramePointerDown).toHaveBeenCalledTimes(1),
		);
		frame.blur();
		listener.port2.dispatchEvent(press());
		await expect(args.onFramePointerDown).toHaveBeenCalledTimes(1);
		listener.port2.dispatchEvent(
			new MessageEvent("message", { data: "pagehide" }),
		);
		frame.focus();
		connect(frame.contentWindow, [other.port2]);
		other.port2.dispatchEvent(press());
		await expect(args.onFramePointerDown).toHaveBeenCalledTimes(2);
		listener.port1.close();
		other.port1.close();
		other.port2.close();
	},
};

export const FitsItsContent: Story = {
	play: async ({ canvasElement }) => {
		const frame = frameOf(canvasElement, "deploy-status.html");
		await waitFor(() =>
			expect(Number.parseFloat(frame.style.height)).toBeGreaterThan(240),
		);
		await expect(scaleOf(frame)).toBe(1);
	},
};

export const TallPageCappedAndScrolls: Story = {
	args: { src: CHANGELOG, title: "changelog.html" },
	play: async ({ canvasElement }) => {
		const frame = frameOf(canvasElement, "changelog.html");
		await waitFor(() => expect(frame.style.height).toBe("480px"));
	},
};

export const WidePageShrunkToFit: Story = {
	args: { src: WIDE_TABLE, title: "benchmarks.html" },
	play: async ({ canvasElement }) => {
		const frame = frameOf(canvasElement, "benchmarks.html");
		await waitFor(() => expect(scaleOf(frame)).toBeLessThan(1));
	},
};

export const WidePageAtFullSize: Story = {
	args: { src: WIDE_TABLE, title: "benchmarks.html", zoom: 1 },
};

export const ZoomedOut: Story = {
	args: { zoom: 0.5 },
};

export const ZoomedIn: Story = {
	args: { zoom: 1.5 },
};

function PreviewWithToolbar({
	onClose,
	src,
	title,
	zoom: initialZoom,
}: {
	src: string;
	title: string;
	zoom: PreviewZoom;
	onClose: () => void;
}) {
	const [zoom, setZoom] = useState<PreviewZoom>(initialZoom);
	const [fullScreen, setFullScreen] = useState(false);
	return (
		<>
			<div className="flex items-center justify-between border-border border-b bg-foreground/[0.03] px-3 py-1.5">
				<span className="font-mono text-muted-foreground text-xs">{title}</span>
				<div className="flex items-center gap-1 text-muted-foreground">
					<ZoomMenu
						className="hover:bg-foreground/10 hover:text-foreground"
						onChange={setZoom}
						zoom={zoom}
					/>
					<button
						className="h-6 rounded-md px-1.5 text-xs hover:bg-foreground/10 hover:text-foreground"
						onClick={() => setFullScreen(true)}
						type="button"
					>
						Open full screen
					</button>
				</div>
			</div>
			<HtmlPreviewFrame src={src} title={title} zoom={zoom} />
			{fullScreen && (
				<HtmlPreviewDialog
					initialZoom={zoom}
					onClose={() => {
						setFullScreen(false);
						onClose();
					}}
					src={src}
					title={title}
				/>
			)}
		</>
	);
}

const onClose = fn();

export const ZoomMenuOpen: Story = {
	args: { src: WIDE_TABLE, title: "benchmarks.html" },
	render: (args) => <PreviewWithToolbar {...args} onClose={onClose} />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: /^Zoom/ }),
		);
		const menu = await within(document.body).findByRole("menu");
		await expect(
			within(menu).getByRole("menuitemradio", { name: "Fit" }),
		).toBeChecked();
		await expect(within(menu).getAllByRole("menuitemradio")).toHaveLength(5);
	},
};

export const ZoomPicked: Story = {
	args: { src: WIDE_TABLE, title: "benchmarks.html" },
	render: (args) => <PreviewWithToolbar {...args} onClose={onClose} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /^Zoom/ }));
		await userEvent.click(
			await within(document.body).findByRole("menuitemradio", { name: "75%" }),
		);
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: /^Zoom/ })).toHaveTextContent(
				"75%",
			),
		);
		await waitFor(() =>
			expect(scaleOf(frameOf(canvasElement, "benchmarks.html"))).toBe(0.75),
		);
	},
};

export const FullScreenDialog: Story = {
	render: (args) => <PreviewWithToolbar {...args} onClose={onClose} />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open full screen" }),
		);
		const dialog = await within(document.body).findByRole("dialog", {
			name: "deploy-status.html",
		});
		await expect(
			within(dialog).getByRole("button", { name: /^Zoom/ }),
		).toHaveTextContent("Fit");
		await expect(
			within(dialog).getByRole("button", { name: "Close" }),
		).toBeVisible();
		await expect(within(dialog).getByTitle("deploy-status.html")).toBeVisible();
	},
};
