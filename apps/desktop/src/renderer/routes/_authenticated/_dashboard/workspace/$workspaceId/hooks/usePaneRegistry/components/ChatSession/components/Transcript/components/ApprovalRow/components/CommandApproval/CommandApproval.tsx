import { Trans, useLingui } from "@lingui/react/macro";
import { commandPreview } from "@superset/chat/core";
import type { ApprovalRequest } from "@superset/chat/protocol";
import { ChevronRight, SquareTerminal, TriangleAlert } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { CopyButton } from "../../../../../CopyButton";
import { DetailScroll } from "../../../DetailScroll";
import { ToolContentList } from "../../../ToolContentList";

function revealDeletion(element: HTMLElement | null) {
	element?.scrollIntoView({ block: "center", container: "nearest" });
}

export function CommandApproval({
	item,
	command,
	unrestricted,
	children,
}: {
	item: ApprovalRequest;
	command: string;
	unrestricted: boolean;
	children: ReactNode;
}) {
	const { t } = useLingui();
	const [expanded, setExpanded] = useState(false);
	const detailId = useId();
	const description =
		item.title.trim() !== command.trim() && item.title !== item.reason
			? item.title
			: undefined;
	const detail = item.detail?.filter(
		(entry) =>
			entry.type !== "terminal" ||
			entry.command !== command ||
			entry.output ||
			entry.exitCode != null,
	);
	const { preview, deletion } = commandPreview(command, item.reason);
	const canExpand = preview !== command || !!deletion;
	const reason = deletion
		? t({
				message:
					"An empty path variable could cause this command to delete the wrong folder.",
			})
		: item.reason;
	return (
		<fieldset
			className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-warning/30 bg-warning/[0.04] px-3 py-2.5"
			aria-label={t({ message: "Run this command?" })}
		>
			<div className="flex min-w-0 items-start gap-2">
				<SquareTerminal className="mt-1 size-4 shrink-0 text-muted-foreground" />
				<code
					dir="ltr"
					className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[13px] leading-6"
				>
					{preview}
				</code>
				<CopyButton
					className="shrink-0 text-muted-foreground"
					iconClassName="size-4"
					label={t({ message: "Copy command" })}
					text={command}
				/>
			</div>
			{description && (
				<DetailScroll
					className="rounded has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
					contentKey={description}
					focusable
					scrollClassName="max-h-16"
				>
					<p className="break-words text-[13px] text-muted-foreground">
						{description}
					</p>
				</DetailScroll>
			)}
			{(reason || unrestricted) && (
				<div className="flex items-start gap-2 text-[13px] leading-5">
					<TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
					<div className="min-w-0 break-words">
						{unrestricted && (
							<span className="text-muted-foreground">
								<Trans>Still asks in Full access mode</Trans>
							</span>
						)}
						{reason && <p>{reason}</p>}
					</div>
				</div>
			)}
			{canExpand && expanded && (
				<div id={detailId} className="flex min-w-0 flex-col gap-2">
					<DetailScroll
						className="overflow-hidden rounded-lg has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
						contentKey={command}
						focusable
						scrollClassName="bg-background"
						size="summary"
					>
						<pre
							dir="ltr"
							className="whitespace-pre-wrap break-words px-3 py-2 font-mono text-[12.5px] leading-relaxed"
						>
							{deletion ? (
								<>
									{command.slice(0, deletion.start)}
									<mark
										ref={revealDeletion}
										className="rounded-sm bg-warning/25 text-inherit"
									>
										{deletion.text}
									</mark>
									{command.slice(deletion.start + deletion.text.length)}
								</>
							) : (
								command
							)}
						</pre>
					</DetailScroll>
					{deletion && (
						<p className="break-words text-muted-foreground text-xs">
							{item.reason}
						</p>
					)}
				</div>
			)}
			{detail && detail.length > 0 && (
				<ToolContentList itemId={item.id} items={detail} />
			)}
			<div className="mt-1 flex flex-wrap items-center justify-end gap-2">
				{canExpand && (
					<button
						type="button"
						className="group mr-auto flex items-center gap-1 rounded py-1 text-[13px] text-muted-foreground hover:text-foreground"
						aria-expanded={expanded}
						aria-controls={expanded ? detailId : undefined}
						onClick={() => setExpanded(!expanded)}
					>
						<ChevronRight className="size-3.5 group-aria-expanded:rotate-90" />
						<Trans>Full command</Trans>
					</button>
				)}
				{children}
			</div>
		</fieldset>
	);
}
