import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LuFileText } from "react-icons/lu";
import { usePreview } from "../../../../../../providers/WorkspacePreviewProvider";
import { useMessageAuthorDevId } from "../../../../providers/MessageAuthorDevProvider";

interface PageLinkChipProps {
	slug: string;
	href: string;
	children: ReactNode;
}

/**
 * A link to a page, which opens the page beside the thread. In a person's
 * message it is a chip; in a Dev's it stays a link in the sentence, as the
 * page's card shows under the message.
 */
export function PageLinkChip({ slug, href, children }: PageLinkChipProps) {
	const navigate = useNavigate();
	const devId = useMessageAuthorDevId();
	const preview = usePreview();
	const linkedByAddress = typeof children === "string" && children === href;
	const open = (event: { preventDefault: () => void }) => {
		event.preventDefault();
		if (preview) preview.openPage(slug);
		else void navigate({ to: "/pages/$slug", params: { slug } });
	};
	if (devId) {
		return (
			<a
				href={href}
				onClick={open}
				className="font-medium text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"
			>
				{linkedByAddress ? slug : children}
			</a>
		);
	}
	return (
		<a
			href={href}
			onClick={open}
			className="my-0.5 inline-flex max-w-full items-center gap-2 rounded-lg bg-background/50 py-1 pr-2.5 pl-1.5 align-middle text-foreground text-sm no-underline transition-colors hover:bg-background/80"
		>
			<span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground/10">
				<LuFileText className="size-3" aria-hidden="true" />
			</span>
			<span className="min-w-0 truncate font-medium">
				{linkedByAddress ? slug : children}
			</span>
		</a>
	);
}
