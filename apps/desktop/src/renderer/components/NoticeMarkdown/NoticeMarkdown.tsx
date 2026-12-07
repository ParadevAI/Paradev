import { cn } from "@superset/ui/utils";
import { type ReactNode, useEffect, useState } from "react";

type Renderer =
	typeof import("renderer/components/MarkdownRenderer")["MarkdownRenderer"];

let renderer: Renderer | undefined;
let loading: Promise<Renderer> | undefined;

/** The markdown renderer is a large chunk, so it is not in the startup bundle. */
export function loadNoticeMarkdown(): Promise<Renderer> {
	loading ??= import("renderer/components/MarkdownRenderer").then(
		(module) => {
			renderer = module.MarkdownRenderer;
			return renderer;
		},
		(error: unknown) => {
			loading = undefined;
			throw error;
		},
	);
	return loading;
}

interface NoticeMarkdownProps {
	content: string;
	className?: string;
	/** Shown while the renderer loads. */
	pending?: ReactNode;
	/** Renders the notice around its body. Nothing renders until the body is ready, so the notice's actions never show without it. */
	children: (body: ReactNode) => ReactNode;
}

/** A notice body in markdown, or in plain text when the renderer cannot load. */
export function NoticeMarkdown({
	content,
	className,
	pending = null,
	children,
}: NoticeMarkdownProps) {
	const [status, setStatus] = useState<"loading" | "ready" | "failed">(
		renderer ? "ready" : "loading",
	);

	useEffect(() => {
		if (status !== "loading") return;
		let active = true;
		loadNoticeMarkdown().then(
			() => active && setStatus("ready"),
			() => active && setStatus("failed"),
		);
		return () => {
			active = false;
		};
	}, [status]);

	if (status === "loading") return pending;
	const Markdown = status === "ready" ? renderer : undefined;
	return children(
		Markdown ? (
			<Markdown content={content} allowHtml={false} className={className} />
		) : (
			<p className={cn("whitespace-pre-wrap", className)}>{content}</p>
		),
	);
}
