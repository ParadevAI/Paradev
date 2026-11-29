import { fenceState } from "@superset/chat/core";
import { cn } from "@superset/ui/utils";
import type { ComponentProps, FunctionComponent, JSX, ReactNode } from "react";
import { createElement, memo, useMemo } from "react";
import type { Components, ExtraProps, StreamdownProps } from "streamdown";
import { defaultRemarkPlugins, Streamdown } from "streamdown";
import { TABLE_CLASSNAME, TABLE_SCROLLER_CLASSNAME } from "./constants";
import { separateOrderedLists } from "./utils/separateOrderedLists";

/**
 * Streamdown's `Components` is an intersection — per-tag props on one side, an
 * index signature on the other — so a renderer has to accept what either side
 * may pass. Only `className` is read; everything else is handed straight back
 * to the tag. `node` is the markdown AST node, which belongs to the renderer
 * rather than to the DOM.
 */
export type RendererProps = ExtraProps & {
	className?: unknown;
	children?: ReactNode;
};
type MarkdownRenderer = FunctionComponent<RendererProps>;

function ownClassName(className: unknown): string | null {
	return typeof className === "string" ? className : null;
}

type Direction = "auto" | "ltr" | "rtl";

function styled(
	tag: keyof JSX.IntrinsicElements,
	classes: string,
	direction?: (node: RendererProps["node"]) => Direction,
): MarkdownRenderer {
	return function StyledMarkdownElement({ node, className, ...rest }) {
		return createElement(tag, {
			...(direction && { dir: direction(node) }),
			...rest,
			className: cn(classes, ownClassName(className)),
		});
	};
}

type MarkdownNode = { value?: unknown; children?: readonly MarkdownNode[] };

const STRONG_LETTER = /\p{L}/u;
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/** The first letter in the node's text, depth first, or null if it has none. */
function firstLetter(node: MarkdownNode | undefined): string | null {
	if (!node) return null;
	if (typeof node.value === "string") {
		return node.value.match(STRONG_LETTER)?.[0] ?? null;
	}
	for (const child of node.children ?? []) {
		const letter = firstLetter(child);
		if (letter) return letter;
	}
	return null;
}

/**
 * Direction for a container whose text sits in child blocks. `dir="auto"`
 * can't work there: the browser skips descendants that carry their own
 * `dir`, finds no text, and settles on left to right — so the quote border
 * or list marker would stay on the left of Arabic content.
 */
function textDirection(node: RendererProps["node"]): Direction {
	const letter = firstLetter(node);
	if (!letter) return "auto";
	return RTL_LETTER.test(letter) ? "rtl" : "ltr";
}

/**
 * A block that takes its direction from its own first strong character, so
 * an Arabic paragraph runs right to left while the English one beside it
 * stays left to right. Spacing uses logical sides to follow the direction.
 */
function block(
	tag: keyof JSX.IntrinsicElements,
	classes: string,
): MarkdownRenderer {
	return styled(tag, classes, () => "auto");
}

/** A block that holds other blocks, oriented by the text inside them. */
function container(
	tag: keyof JSX.IntrinsicElements,
	classes: string,
): MarkdownRenderer {
	return styled(tag, classes, textDirection);
}

function Link({
	node: _node,
	className,
	children,
	href,
	...rest
}: RendererProps & ComponentProps<"a">) {
	return (
		<a
			href={href}
			rel="noreferrer"
			target="_blank"
			title={href}
			{...rest}
			className={cn(
				"text-link underline-offset-2 wrap-anywhere hover:text-link-hover hover:underline",
				ownClassName(className),
			)}
		>
			{children}
		</a>
	);
}

function Table({ node: _node, className, children, ...rest }: RendererProps) {
	return (
		<div className={cn("mb-2", TABLE_SCROLLER_CLASSNAME)}>
			<table {...rest} className={cn(TABLE_CLASSNAME, ownClassName(className))}>
				{children}
			</table>
		</div>
	);
}

function Rule() {
	return (
		<div className="py-2">
			<hr className="border-border" />
		</div>
	);
}

/**
 * How a chat renders agent markdown: a document's measured spacing in a
 * narrow column. Streamdown zeroes the first child's top margin and the last
 * child's bottom margin inside every root it renders, and a streamed message
 * is one root per block, so the space above an element is the surface's gap
 * and the extra room a heading or a rule asks for is padding, which that
 * reset leaves alone.
 */
export const chatMarkdownComponents = {
	p: block("p", "mb-2 last:mb-0"),
	h1: block("h1", "mb-2 pt-2 font-semibold text-lg"),
	h2: block("h2", "mb-2 pt-2 font-semibold text-base"),
	h3: block("h3", "mb-2 pt-1 font-semibold"),
	h4: block("h4", "mb-1 pt-1 font-medium"),
	h5: block("h5", "mb-1 font-semibold text-muted-foreground uppercase"),
	h6: block("h6", "mb-1 font-semibold text-muted-foreground text-xs uppercase"),
	ul: container("ul", "mb-2 list-disc ps-5"),
	ol: container("ol", "mb-2 list-decimal ps-5"),
	// A task item wears its checkbox where the marker would be.
	li: block(
		"li",
		"mb-1 [&.task-list-item]:list-none [&.task-list-item_input]:-ms-5 [&.task-list-item_input]:me-[7px] [&.task-list-item_input]:accent-foreground",
	),
	a: Link,
	inlineCode: styled(
		"code",
		"rounded bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-xs",
	),
	blockquote: container(
		"blockquote",
		"mb-2 border-border border-s-2 ps-3 text-muted-foreground",
	),
	table: Table,
	thead: styled("thead", "bg-foreground/[0.04]"),
	th: block("th", "border border-border px-2 py-1 text-start font-medium"),
	td: block("td", "border border-border px-2 py-1"),
	hr: Rule,
} satisfies Components;

// The default placeholder href is blocked by Streamdown's URL filter, which
// shows a half-written link as "label [blocked]" until its URL closes.
const REMEND_OPTIONS = { linkMode: "text-only" } as const;

/** For the root that opens a message: nothing above it to make room for. */
export const chatMarkdownFirstBlock = "[&>:first-child]:pt-0";

export type ChatMarkdownProps = {
	children: string;
	className?: string;
	/** Renderers a surface adds on top of the shared skin, such as its own code block. */
	components?: Components;
	/** Remark plugins a surface runs after Streamdown's own. */
	remarkPlugins?: NonNullable<StreamdownProps["remarkPlugins"]>;
	/** The text is finished, so an unclosed `*` or `**` is literal, not formatting still arriving. */
	complete?: boolean;
};

/** One block of agent markdown, rendered the way every chat surface does. */
export const ChatMarkdown = memo(function ChatMarkdown({
	children,
	className,
	components,
	remarkPlugins,
	complete = false,
}: ChatMarkdownProps): ReactNode {
	const merged = useMemo(
		() =>
			components
				? { ...chatMarkdownComponents, ...components }
				: chatMarkdownComponents,
		[components],
	);
	// Streamdown tells a code renderer its fence is still open only while
	// the text is animating; a block that ends inside a fence is exactly that.
	const fenceOpen = useMemo(() => fenceState(children).open, [children]);
	const markdown = useMemo(() => separateOrderedLists(children), [children]);
	const mergedRemarkPlugins = useMemo(
		() =>
			remarkPlugins
				? [...Object.values(defaultRemarkPlugins), ...remarkPlugins]
				: undefined,
		[remarkPlugins],
	);
	return (
		// The elements carry their own bottom margins, so Streamdown's
		// `space-y-4` between root children goes.
		<Streamdown
			className={cn("space-y-0 break-words", className)}
			components={merged}
			isAnimating={fenceOpen}
			linkSafety={{ enabled: false }}
			mode="streaming"
			parseIncompleteMarkdown={!complete}
			remarkPlugins={mergedRemarkPlugins}
			remend={REMEND_OPTIONS}
		>
			{markdown}
		</Streamdown>
	);
});
