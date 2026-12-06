import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef, useState } from "react";
import { expect, waitFor, within } from "storybook/test";
import { ComposerDropZone, useComposerDropZone } from "./ComposerDropZone";

const DRAG_REPEAT_MS = 100;

function filesTransfer(): DataTransfer {
	const transfer = new DataTransfer();
	transfer.items.add(
		new File(["export const retries = 3;\n"], "relay.config.ts", {
			type: "text/typescript",
		}),
	);
	transfer.items.add(
		new File(["2026-12-04T09:14:02Z relay reconnect loop\n"], "relay.log", {
			type: "text/plain",
		}),
	);
	return transfer;
}

function dragEvent(type: "dragover" | "drop", dataTransfer: DataTransfer) {
	return new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
}

function AttachedFiles() {
	const zone = useComposerDropZone();
	const [names, setNames] = useState<string[]>([]);
	useEffect(
		() =>
			zone?.register((files) =>
				setNames((current) => [
					...current,
					...Array.from(files, (file) => file.name),
				]),
			),
		[zone],
	);
	return (
		<div className="rounded-2xl bg-card px-4 py-3 ring-1 ring-border">
			{names.length === 0 ? (
				<p className="text-muted-foreground">
					Ask to make changes, or drop files anywhere on this pane
				</p>
			) : (
				<ul aria-label="Attached files" className="flex flex-wrap gap-2">
					{names.map((name) => (
						<li
							className="rounded-md bg-foreground/[0.06] px-2 py-1 font-mono text-xs"
							key={name}
						>
							{name}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function Transcript() {
	return (
		<div className="flex flex-1 flex-col gap-4">
			<p className="ml-auto max-w-[80%] rounded-2xl bg-secondary px-4 py-2.5 text-secondary-foreground">
				The relay keeps reconnecting every few seconds. Can you look at the
				backoff?
			</p>
			<p className="text-foreground/90">
				The retry timer resets on every close event, so the delay never grows.
				Attach the relay log and I will confirm against the timestamps.
			</p>
		</div>
	);
}

/** The zone clears its overlay 200 ms after the last dragover, as a real drag keeps sending them. */
function HeldDrag() {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const send = () =>
			ref.current?.dispatchEvent(dragEvent("dragover", filesTransfer()));
		send();
		const timer = window.setInterval(send, DRAG_REPEAT_MS);
		return () => window.clearInterval(timer);
	}, []);
	return <div ref={ref} />;
}

const meta = {
	title: "Chat/ComposerDropZone",
	component: ComposerDropZone,
	args: {
		className:
			"flex h-[28rem] flex-col gap-6 bg-background p-8 text-sm text-foreground",
		children: (
			<>
				<Transcript />
				<AttachedFiles />
			</>
		),
	},
} satisfies Meta<typeof ComposerDropZone>;

export default meta;
type Story = StoryObj<typeof meta>;

const overlayOf = (canvasElement: HTMLElement, label: string) =>
	within(canvasElement).getByText(label).parentElement;

export const Idle: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			overlayOf(canvasElement, "Drop files to attach"),
		).toHaveAttribute("aria-hidden", "true");
	},
};

export const DraggingFiles: Story = {
	args: {
		children: (
			<>
				<Transcript />
				<AttachedFiles />
				<HeldDrag />
			</>
		),
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(overlayOf(canvasElement, "Drop files to attach")).toHaveAttribute(
				"aria-hidden",
				"false",
			),
		);
	},
};

export const CustomLabel: Story = {
	args: {
		label: "Drop logs for the agent to read",
		children: (
			<>
				<Transcript />
				<AttachedFiles />
				<HeldDrag />
			</>
		),
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				overlayOf(canvasElement, "Drop logs for the agent to read"),
			).toHaveAttribute("aria-hidden", "false"),
		);
	},
};

export const FilesDropped: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		canvas
			.getByText(/drop files anywhere/)
			.dispatchEvent(dragEvent("drop", filesTransfer()));
		const list = await canvas.findByRole("list", { name: "Attached files" });
		await expect(within(list).getByText("relay.config.ts")).toBeVisible();
		await expect(within(list).getByText("relay.log")).toBeVisible();
		await expect(
			overlayOf(canvasElement, "Drop files to attach"),
		).toHaveAttribute("aria-hidden", "true");
	},
};

export const TextDragIgnored: Story = {
	play: async ({ canvasElement }) => {
		const transfer = new DataTransfer();
		transfer.setData("text/plain", "packages/host-service/src/relay.ts");
		within(canvasElement)
			.getByText(/drop files anywhere/)
			.dispatchEvent(dragEvent("dragover", transfer));
		await expect(
			overlayOf(canvasElement, "Drop files to attach"),
		).toHaveAttribute("aria-hidden", "true");
	},
};
