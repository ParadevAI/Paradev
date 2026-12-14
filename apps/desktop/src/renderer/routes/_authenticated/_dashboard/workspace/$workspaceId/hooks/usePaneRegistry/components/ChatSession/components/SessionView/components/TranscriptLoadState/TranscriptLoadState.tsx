import { msg } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { RefreshCw } from "lucide-react";
import { useDelayElapsed } from "renderer/hooks/useDelayElapsed";
import { PaneLoader } from "../../../../../PaneLoader";

const SLOW_LOAD_MS = 500;
const STALLED_LOAD_MS = 15_000;
const LOADING_CHAT = msg({ message: "Loading chat" });

export function TranscriptLoadState({
	empty,
	loading,
	failing = false,
	onRetry,
	stalledAfterMs = STALLED_LOAD_MS,
}: {
	empty: boolean;
	loading: boolean;
	/** The last attempt to load the chat failed; the next one is waiting. */
	failing?: boolean;
	onRetry?: () => void;
	stalledAfterMs?: number;
}) {
	const slow = useDelayElapsed(loading, SLOW_LOAD_MS);
	const stalled = useDelayElapsed(loading, stalledAfterMs);

	if (!empty || !loading || !slow) return null;
	if (stalled && failing && onRetry) {
		return (
			<div className="absolute inset-0 flex items-center justify-center p-4">
				<div
					role="status"
					className="flex max-w-xs flex-col items-center gap-3 text-center"
				>
					<div className="flex flex-col gap-1">
						<p className="text-sm font-medium text-foreground">
							<Trans>This chat isn't answering</Trans>
						</p>
						<p className="text-[13px] leading-relaxed text-muted-foreground">
							<Trans>
								The workspace may still be starting, or it can't be reached
								right now. Paradev keeps trying.
							</Trans>
						</p>
					</div>
					<Button
						size="sm"
						variant="secondary"
						className="h-7 gap-1.5 px-2.5 text-[13px] font-medium"
						onClick={onRetry}
					>
						<RefreshCw className="size-3.5" strokeWidth={2} aria-hidden />
						<Trans>Retry</Trans>
					</Button>
				</div>
			</div>
		);
	}
	return (
		<PaneLoader
			className="pointer-events-none absolute inset-0"
			message={LOADING_CHAT}
		/>
	);
}
