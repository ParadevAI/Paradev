import type { I18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Progress } from "@superset/ui/progress";
import { toast } from "@superset/ui/sonner";
import { X } from "lucide-react";
import {
	progressPercent,
	useWorkspaceMoveProgressStore,
	type WorkspaceMoveProgress,
} from "../../stores/workspaceMoveProgressStore";
import { describeMoveError } from "../../utils/describeMoveError";

const ENDED = new Set([
	"ready",
	"partial",
	"failed",
	"cancelled",
	"unverified",
]);
const CANCELLABLE = new Set(["saving"]);

export function WorkspaceMoveToast({ moveId }: { moveId: string }) {
	const { t, i18n } = useLingui();
	const move = useWorkspaceMoveProgressStore((state) => state.moves[moveId]);
	const remove = useWorkspaceMoveProgressStore((state) => state.remove);
	if (!move) return null;
	const ended = ENDED.has(move.stage);
	const { name, destination } = move;
	// Chats that did not arrive show their own reason in their pane.
	const failure =
		move.stage === "failed" && move.failedDuring !== "moving-chats"
			? describeMoveError(move.error)
			: null;
	const stopAndMove = failure && move.stopAndMove;
	const retry = failure ? move.retry : null;
	const openable = move.open !== null && !failure && ended;
	const showSkipped = ended && !failure && move.stayed.length > 0;
	const openOriginal = showSkipped ? move.openOriginal : undefined;

	const title =
		move.stage === "failed"
			? t({ message: `Couldn't move ${name}` })
			: move.stage === "cancelled"
				? t({ message: `Stopped moving ${name}` })
				: move.stage === "unverified"
					? t({ message: "Couldn't check the move" })
					: ended
						? t({ message: `Moved ${name} to ${destination}` })
						: t({ message: `Moving ${name} to ${destination}` });

	const dismiss = () => {
		toast.dismiss(moveId);
		remove(moveId);
	};

	return (
		<div className="group/move-toast w-[356px] rounded-lg border border-border bg-popover p-4 shadow-lg select-text">
			<div className="flex items-start justify-between gap-2">
				<p className="min-w-0 truncate text-sm font-semibold text-popover-foreground">
					{title}
				</p>
				<button
					type="button"
					onClick={dismiss}
					aria-label={t({ message: "Dismiss" })}
					className="text-muted-foreground transition-colors hover:text-foreground"
				>
					<X className="size-3.5" />
				</button>
			</div>
			<p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
				{failure ? failure.reason : describe(move, i18n)}
			</p>
			{failure?.details && (
				<details className="mt-2 text-[11px] text-muted-foreground/70">
					<summary className="cursor-pointer select-none">
						<Trans>Details</Trans>
					</summary>
					<p className="mt-1 font-mono break-words">{failure.details}</p>
				</details>
			)}
			{showSkipped && (
				<>
					{move.stage !== "ready" && (
						<p className="mt-1 text-xs text-muted-foreground">
							{stayedSentence(move.stayed.length, i18n)}
						</p>
					)}
					<details className="mt-2 text-xs text-muted-foreground">
						<summary className="cursor-pointer select-none">
							<Trans>Details</Trans>
						</summary>
						<ul className="mt-1 max-h-40 space-y-1.5 overflow-y-auto">
							{move.stayed.map((chat) => (
								<li className="break-words" key={chat.chatSessionId}>
									<span className="font-medium text-popover-foreground">
										{chat.title || t({ message: "Untitled chat" })}
									</span>
									<p>{skipReason(chat.reason, i18n)}</p>
								</li>
							))}
						</ul>
					</details>
				</>
			)}
			{ended && !failure && move.stayedTerminals.length > 0 && (
				<p className="mt-1 truncate text-xs text-muted-foreground/70">
					{move.stage === "ready"
						? move.stayedTerminals.join(", ")
						: `${stayedTerminalsSentence(move.stayedTerminals.length, i18n)} ${move.stayedTerminals.join(", ")}`}
				</p>
			)}
			{ended && !failure && move.notRestartedTerminals.length > 0 && (
				<p className="mt-1 break-words text-xs text-popover-foreground">
					<Trans>
						Check these terminals on both devices before restarting them.
					</Trans>{" "}
					{move.notRestartedTerminals.join(", ")}
				</p>
			)}
			{!ended && (
				<Progress className="mt-3 h-1.5" value={progressPercent(move)} />
			)}
			{((move.cancel && CANCELLABLE.has(move.stage)) ||
				stopAndMove ||
				retry ||
				openable ||
				openOriginal) && (
				<div className="mt-3 flex justify-end gap-2">
					{move.cancel && CANCELLABLE.has(move.stage) && (
						<Button size="sm" variant="outline" onClick={move.cancel}>
							<Trans>Cancel move</Trans>
						</Button>
					)}
					{stopAndMove && (
						<Button size="sm" variant="outline" onClick={stopAndMove}>
							<Trans>Stop and move</Trans>
						</Button>
					)}
					{retry && (
						<Button size="sm" onClick={retry}>
							<Trans>Try again</Trans>
						</Button>
					)}
					{openOriginal && (
						<Button size="sm" variant="outline" onClick={openOriginal}>
							<Trans>Open the original workspace</Trans>
						</Button>
					)}
					{openable && move.open && (
						<Button size="sm" onClick={move.open}>
							{move.stayed.length > 0 || move.chats?.failed ? (
								<Trans>Open new workspace</Trans>
							) : (
								<Trans>Open</Trans>
							)}
						</Button>
					)}
				</div>
			)}
		</div>
	);
}

function describe(move: WorkspaceMoveProgress, i18n: I18n): string {
	const chats = move.chats;
	switch (move.stage) {
		case "saving":
			return i18n._(msg({ message: "Saving its work and its chats…" }));
		case "creating":
			return i18n._(msg({ message: "Setting up the new workspace…" }));
		case "moving-chats": {
			if (!chats || chats.total === 0) {
				return i18n._(msg({ message: "Finishing the move…" }));
			}
			const done = chats.ready + chats.failed;
			if (done === 0) {
				return move.toCloud
					? i18n._(msg({ message: "Starting the cloud workspace…" }))
					: i18n._(
							msg({
								message: plural(chats.total, {
									one: "Moving its chat…",
									other: "Moving its chats…",
								}),
							}),
						);
			}
			return i18n._(
				msg({
					message: plural(chats.total, {
						one: `${done} of # chat moved`,
						other: `${done} of # chats moved`,
					}),
				}),
			);
		}
		case "ready":
			if (move.terminalsPending) {
				return i18n._(msg({ message: "Moving its terminals…" }));
			}
			if (move.stayed.length > 0) {
				return stayedSentence(move.stayed.length, i18n);
			}
			if (move.stayedTerminals.length > 0) {
				return stayedTerminalsSentence(move.stayedTerminals.length, i18n);
			}
			return i18n._(msg({ message: "This workspace moved" }));
		case "partial":
			return i18n._(
				msg({
					message: plural(chats?.failed ?? 0, {
						one: "# chat could not move. Open it to try again.",
						other: "# chats could not move. Open them to try again.",
					}),
				}),
			);
		case "cancelled":
			return i18n._(
				msg({
					message: `${move.name} stays where it was. If an agent was working, it may have been stopped.`,
				}),
			);
		case "unverified":
			return i18n._(
				msg({
					message:
						"Open the new workspace to see each chat. A chat that didn't move is still in the original workspace.",
				}),
			);
		case "failed":
			return i18n._(
				msg({
					message:
						"Its chats didn't move and are still in the original workspace. Open the new workspace to see why and try again.",
				}),
			);
	}
}

function skipReason(reason: string, i18n: I18n): string {
	switch (reason) {
		case "unsupported_agent":
			return i18n._(
				msg({ message: "This agent doesn’t support chat transfers." }),
			);
		case "too_many":
			return i18n._(msg({ message: "This move reached the chat limit." }));
		case "moved_away":
		case "This chat is not in the workspace that moves":
			return i18n._(msg({ message: "This chat already moved." }));
		case "failed":
			return i18n._(
				msg({ message: "Couldn’t prepare this chat for transfer." }),
			);
		case "The chat changed after it was packed":
			return i18n._(msg({ message: "This chat changed during the move." }));
		default:
			return describeMoveError(reason).reason;
	}
}

function stayedSentence(count: number, i18n: I18n): string {
	return i18n._(
		msg({
			message: plural(count, {
				one: "# chat is still in the original workspace.",
				other: "# chats are still in the original workspace.",
			}),
		}),
	);
}

function stayedTerminalsSentence(count: number, i18n: I18n): string {
	return i18n._(
		msg({
			message: plural(count, {
				one: "# terminal stayed in the old workspace.",
				other: "# terminals stayed in the old workspace.",
			}),
		}),
	);
}
