import { Trans } from "@lingui/react/macro";
import type { DesktopNotice } from "@superset/shared/desktop-notices";
import { Button } from "@superset/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@superset/ui/popover";
import type { ReactNode } from "react";
import {
	loadNoticeMarkdown,
	NoticeMarkdown,
} from "renderer/components/NoticeMarkdown";

interface PreUpdateConfirmPopoverProps {
	open: boolean;
	notice: DesktopNotice | null;
	onConfirm: () => void;
	onCancel: () => void;
	side?: "top" | "bottom";
	children: ReactNode;
}

/**
 * Confirmation for `trigger: "pre-update"` notices — anchored to the update
 * pill, shown only at the moment of update intent. Backing out is
 * session-only: the next update click asks again.
 */
export function PreUpdateConfirmPopover({
	open,
	notice,
	onConfirm,
	onCancel,
	side = "top",
	children,
}: PreUpdateConfirmPopoverProps) {
	if (!notice) return <>{children}</>;

	const prefetch = () => {
		loadNoticeMarkdown().catch(() => {});
	};
	const anchor = (
		<PopoverAnchor
			className="inline-flex shrink-0"
			onPointerEnter={prefetch}
			onFocus={prefetch}
		>
			{children}
		</PopoverAnchor>
	);

	return (
		<NoticeMarkdown
			content={notice.body}
			className="h-auto overflow-visible text-xs [&_article]:max-w-none [&_article]:p-0 [&_img]:mx-auto [&_img]:max-h-32 [&_img]:rounded-none"
			active={open}
			pending={<Popover open={false}>{anchor}</Popover>}
		>
			{(body) => (
				<Popover open={open} onOpenChange={(o) => !o && onCancel()}>
					{anchor}
					<PopoverContent
						side={side}
						align="start"
						className="relative w-72 overflow-hidden rounded-none p-0"
					>
						<div className="p-3.5">
							{body}
							<div className="mt-3 flex justify-end gap-1.5">
								<Button variant="ghost" size="sm" onClick={onCancel}>
									<Trans>Not now</Trans>
								</Button>
								<Button size="sm" onClick={onConfirm}>
									<Trans>Continue update</Trans>
								</Button>
							</div>
						</div>
					</PopoverContent>
				</Popover>
			)}
		</NoticeMarkdown>
	);
}
