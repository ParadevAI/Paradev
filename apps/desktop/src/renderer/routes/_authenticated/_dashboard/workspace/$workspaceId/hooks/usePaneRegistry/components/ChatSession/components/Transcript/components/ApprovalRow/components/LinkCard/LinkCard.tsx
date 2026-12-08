import { Trans } from "@lingui/react/macro";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { ExternalLink } from "lucide-react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { BreakAtSeparators } from "../../../BreakAtSeparators";

function isWebUrl(url: string): boolean {
	return /^https?:\/\//i.test(url) && URL.canParse(url);
}

function AnsweredLabel({ decision }: { decision: Decision | undefined }) {
	switch (decision?.type) {
		case "decline":
			return <Trans>Declined</Trans>;
		case "cancel":
			return <Trans>Canceled</Trans>;
		default:
			return <Trans>Opened</Trans>;
	}
}

export function LinkCard({
	afterTarget,
	item,
	onRespond,
	url,
}: {
	afterTarget: boolean;
	item: ApprovalRequest;
	onRespond: (approvalId: string, decision: Decision) => void;
	url: string;
}) {
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const pending = item.status === "pending";
	const openable = isWebUrl(url);

	return (
		<div
			className={cn(
				"flex flex-col gap-2.5",
				pending
					? "rounded-xl border border-warning/30 bg-warning/[0.04] p-3"
					: afterTarget
						? "px-1 py-0.5"
						: "rounded-xl border border-border/60 bg-muted/20 px-3 py-2",
			)}
		>
			<div className="flex min-w-0 items-center gap-2 text-sm">
				<ExternalLink
					className={cn(
						"size-4 shrink-0",
						pending ? "text-warning" : "text-muted-foreground",
					)}
				/>
				{pending ? (
					<span className="font-medium">
						<Trans>Open this link?</Trans>
					</span>
				) : (
					!afterTarget && (
						<span className="min-w-0 flex-1 truncate text-muted-foreground">
							{item.title}
						</span>
					)
				)}
				{item.status === "stale" && (
					<Badge className={cn(!afterTarget && "ml-auto")} variant="outline">
						<Trans>Expired</Trans>
					</Badge>
				)}
				{item.status === "answered" && (
					<Badge className={cn(!afterTarget && "ml-auto")} variant="secondary">
						<AnsweredLabel decision={item.decision} />
					</Badge>
				)}
			</div>
			{pending && (
				<>
					<p className="break-words text-muted-foreground text-sm">
						<BreakAtSeparators text={item.title} />
					</p>
					<p className="select-text break-all rounded-lg bg-background/70 px-3 py-2 font-mono text-[12.5px]">
						{url}
					</p>
					<div className="flex items-center justify-end gap-2">
						<Button
							onClick={() => onRespond(item.id, { type: "decline" })}
							size="sm"
							variant="outline"
						>
							<Trans>Decline</Trans>
						</Button>
						<Button
							disabled={!openable || openUrl.isPending}
							onClick={() =>
								openUrl.mutate(url, {
									onSuccess: () => onRespond(item.id, { type: "accept" }),
								})
							}
							size="sm"
						>
							<Trans>Open link</Trans>
						</Button>
					</div>
				</>
			)}
		</div>
	);
}
