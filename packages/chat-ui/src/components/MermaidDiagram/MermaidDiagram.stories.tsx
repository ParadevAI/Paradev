import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { DiagramLightbox } from "./components/DiagramLightbox";
import { useMermaidDiagram } from "./hooks/useMermaidDiagram";
import { MermaidDiagram } from "./MermaidDiagram";
import { MermaidRendererProvider } from "./providers/MermaidRendererProvider";
import type { MermaidRenderer } from "./types";

const FLOWCHART = `flowchart TD
  Prompt[User prompt] --> Plan{Plan mode?}
  Plan -- yes --> Draft[Draft a plan]
  Plan -- no --> Edit[Edit files]
  Draft --> Approve{Approved?}
  Approve -- yes --> Edit
  Approve -- no --> Draft
  Edit --> Test[Run bun test]
  Test -- fails --> Edit
  Test -- passes --> PR[Open pull request]`;

const SEQUENCE = `sequenceDiagram
  participant Desktop
  participant Relay
  participant Host as host-service
  Desktop->>Relay: connect(workspaceId)
  Relay->>Host: dial
  Host-->>Relay: ready
  Relay-->>Desktop: session opened
  Desktop->>Host: terminals.write(chunk)
  Host-->>Desktop: drain`;

const WIDE_PIPELINE = `flowchart LR
  Push[git push] --> Lint[biome check] --> Types[tsc --noEmit] --> Unit[bun test] --> Stories[test:stories] --> Build[turbo build] --> Sign[codesign] --> Notarize[notarize] --> Upload[upload artifacts] --> Canary[desktop-canary] --> Release[stable release]`;

const UNFINISHED_EDGE = `flowchart TD
  Prompt[User prompt] -->`;

const LABEL = "Expand diagram";

const neverSettles: MermaidRenderer = () => new Promise<string>(() => {});

function MermaidFence({
	className,
	onExpand,
	renderer,
	source,
}: {
	/** Mermaid source, drawn by the same hook and renderer the chat uses. */
	source: string;
	onExpand?: () => void;
	/** Replaces the real renderer, to hold a state the real one passes through. */
	renderer?: MermaidRenderer;
	className?: string;
}) {
	const fence = (
		<DrawnFence className={className} onExpand={onExpand} source={source} />
	);
	return renderer ? (
		<MermaidRendererProvider renderer={renderer}>
			{fence}
		</MermaidRendererProvider>
	) : (
		fence
	);
}

function DrawnFence({
	className,
	onExpand,
	source,
}: {
	source: string;
	onExpand?: () => void;
	className?: string;
}) {
	const diagram = useMermaidDiagram(source);
	const [expanded, setExpanded] = useState(false);
	if (diagram.status === "error") {
		return (
			<pre className="whitespace-pre-wrap font-mono text-destructive text-xs">
				Diagram could not be drawn: {diagram.error}
			</pre>
		);
	}
	if (diagram.status !== "ready") {
		return <p className="text-muted-foreground text-xs">Drawing diagram</p>;
	}
	return (
		<>
			<MermaidDiagram
				className={className}
				label={LABEL}
				onExpand={() => {
					setExpanded(true);
					onExpand?.();
				}}
				svg={diagram.svg}
			/>
			{expanded && (
				<DiagramLightbox
					label="Diagram"
					onClose={() => setExpanded(false)}
					svg={diagram.svg}
				/>
			)}
		</>
	);
}

const meta = {
	title: "Chat/MermaidDiagram",
	component: MermaidFence,
	args: { source: FLOWCHART, onExpand: fn() },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof MermaidFence>;

export default meta;
type Story = StoryObj<typeof meta>;

const findDiagram = (canvasElement: HTMLElement) =>
	within(canvasElement).findByRole("figure");

const openLightbox = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		await within(canvasElement).findByRole("button", { name: LABEL }),
	);
	return within(document.body).findByRole("dialog", { name: "Diagram" });
};

export const Flowchart: Story = {
	play: async ({ canvasElement }) => {
		const diagram = await findDiagram(canvasElement);
		await expect(diagram.querySelector("svg.pele")).not.toBeNull();
		await expect(diagram).toHaveTextContent("Open pull request");
		const expand = within(diagram).getByRole("button", { name: LABEL });
		await expect(expand).toBeEmptyDOMElement();
	},
};

export const SequenceDiagram: Story = {
	args: { source: SEQUENCE },
	play: async ({ canvasElement }) => {
		await expect(await findDiagram(canvasElement)).toHaveTextContent(
			"host-service",
		);
	},
};

export const WiderThanTheColumn: Story = {
	args: { source: WIDE_PIPELINE },
	play: async ({ canvasElement }) => {
		const diagram = await findDiagram(canvasElement);
		const svg = diagram.querySelector("svg");
		await expect(svg?.getBoundingClientRect().width).toBeLessThanOrEqual(
			diagram.getBoundingClientRect().width,
		);
	},
};

export const InvalidSource: Story = {
	args: { source: UNFINISHED_EDGE },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(/Diagram could not be drawn/),
		).toHaveTextContent(/Parse error on line \d+/);
	},
};

export const NotADiagram: Story = {
	args: { source: "Restart the relay, then reconnect the desktop app." },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(/No diagram type detected/),
		).toBeVisible();
	},
};

export const Drawing: Story = {
	args: { renderer: neverSettles },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Drawing diagram"),
		).toBeVisible();
	},
};

export const Lightbox: Story = {
	play: async ({ args, canvasElement }) => {
		const dialog = await openLightbox(canvasElement);
		await expect(args.onExpand).toHaveBeenCalledTimes(1);
		await expect(
			within(dialog).getByRole("button", { name: "Reset zoom" }),
		).toHaveTextContent(/^\d+%$/);
	},
};

export const LightboxZoomedToTheLimit: Story = {
	args: { source: SEQUENCE },
	play: async ({ canvasElement }) => {
		const dialog = within(await openLightbox(canvasElement));
		const zoomIn = dialog.getByRole("button", { name: "Zoom in" });
		for (let step = 0; step < 16 && !zoomIn.hasAttribute("disabled"); step++) {
			await userEvent.click(zoomIn);
		}
		await waitFor(() => expect(zoomIn).toBeDisabled());
		await expect(
			dialog.getByRole("button", { name: "Reset zoom" }),
		).toHaveTextContent("400%");
	},
};
