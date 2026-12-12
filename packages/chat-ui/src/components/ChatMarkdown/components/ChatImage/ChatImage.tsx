import { Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { ImageOff } from "lucide-react";
import { type ComponentProps, useState } from "react";
import type { ExtraProps } from "streamdown";
import { remoteImageHost } from "./utils/remoteImageHost";

export type ChatImageProps = ExtraProps & ComponentProps<"img">;

function documentBase(): string {
	return typeof document === "undefined"
		? "file:///"
		: (document.baseURI ?? "file:///");
}

/**
 * An image in agent markdown. One from the network waits behind a placeholder
 * that names its host, so rendering a reply never fetches a URL the agent wrote.
 */
export function ChatImage({
	node: _node,
	src,
	alt,
	className,
	srcSet: _srcSet,
	...rest
}: ChatImageProps) {
	const source = typeof src === "string" ? src : undefined;
	const host = remoteImageHost(source, documentBase());
	const [allowedSrc, setAllowedSrc] = useState<string | null>(null);

	if (host === null || allowedSrc === source) {
		return (
			<img
				{...rest}
				alt={alt}
				className={cn("my-2 h-auto max-w-full rounded-md", className)}
				src={source}
			/>
		);
	}

	return (
		<span
			className="my-1 inline-flex max-w-full items-center gap-2 rounded-md bg-muted px-3 py-2 text-muted-foreground text-sm align-middle"
			title={source}
		>
			<ImageOff aria-hidden className="size-4 shrink-0" />
			<span className="min-w-0 truncate">
				{alt ? `${alt} · ` : ""}
				<Trans>Image from {host}</Trans>
			</span>
			<button
				className="shrink-0 rounded px-1.5 py-0.5 font-medium text-foreground hover:bg-foreground/10"
				onClick={() => setAllowedSrc(source ?? null)}
				type="button"
			>
				<Trans>Load image</Trans>
			</button>
		</span>
	);
}
