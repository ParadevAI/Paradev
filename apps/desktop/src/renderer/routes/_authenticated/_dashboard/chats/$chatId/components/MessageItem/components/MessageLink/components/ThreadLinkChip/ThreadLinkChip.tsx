import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import type { ThreadTarget } from "../../../../../../providers/WorkspacePreviewProvider";

interface ThreadLinkChipProps {
	target: ThreadTarget;
	href: string;
	onOpen: (target: ThreadTarget) => void;
	children: ReactNode;
}

/** A link to a thread, which opens the thread's tab. It stays a link in the sentence. */
export function ThreadLinkChip({
	target,
	href,
	onOpen,
	children,
}: ThreadLinkChipProps) {
	const linkedByAddress = typeof children === "string" && children === href;
	return (
		<a
			href={href}
			onClick={(event) => {
				event.preventDefault();
				onOpen(target);
			}}
			className="font-medium text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"
		>
			{linkedByAddress ? <Trans>Thread</Trans> : children}
		</a>
	);
}
