import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { useEffect, useMemo, useRef } from "react";
import { LuCornerDownLeft, LuLoaderCircle } from "react-icons/lu";
import { useTerminalAgentBindings } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceHostUrl } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { useAgentConfigs } from "renderer/hooks/useAgentConfigs";
import {
	AgentSessionPicker,
	type AgentTarget,
	useAgentSessionTarget,
} from "renderer/routes/_authenticated/_dashboard/components/AgentSessionPicker";

export type {
	AgentSessionPlacement,
	AgentTarget,
} from "renderer/routes/_authenticated/_dashboard/components/AgentSessionPicker";

interface AgentCommentComposerProps {
	workspaceId: string;
	preferredTerminalId?: string;
	/** Short description of what the comment is anchored to ("Lines 3–7",
	 *  a selected element, …), shown in the composer header. */
	contextLabel: string;
	placeholder?: string;
	submitLabel?: string;
	comment: string;
	targetValue: string | null | undefined;
	onTargetChange: (value: string) => void;
	submitting: boolean;
	onCommentChange: (comment: string, displayedTarget: string | null) => void;
	onCancel: () => void;
	onSubmit: (input: {
		comment: string;
		target: AgentTarget;
	}) => void | Promise<void>;
}

export function AgentCommentComposer({
	workspaceId,
	preferredTerminalId,
	contextLabel,
	placeholder,
	submitLabel,
	comment,
	targetValue,
	onTargetChange,
	submitting,
	onCommentChange,
	onCancel,
	onSubmit,
}: AgentCommentComposerProps) {
	const { t } = useLingui();
	const resolvedPlaceholder =
		placeholder ??
		t({
			message: "Ask the AI…",
		});
	const resolvedSubmitLabel =
		submitLabel ??
		t({
			message: "Comment",
		});
	const bindings = useTerminalAgentBindings(workspaceId);
	const sessions = useMemo(
		() =>
			Array.from(bindings.values()).sort(
				(a, b) => b.lastEventAt - a.lastEventAt,
			),
		[bindings],
	);

	const hostUrl = useWorkspaceHostUrl(workspaceId);
	const { data: configs = [] } = useAgentConfigs(hostUrl);

	const { value, resolved, onValueChange } = useAgentSessionTarget({
		sessions,
		configs,
		preferredTerminalId,
		draftSelection: { value: targetValue, onChange: onTargetChange },
	});

	const textareaRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		const el = textareaRef.current;
		if (!el) return;
		el.focus({ preventScroll: true });
		const len = el.value.length;
		el.setSelectionRange(len, len);
	}, []);

	const canSubmit =
		comment.trim().length > 0 && !submitting && resolved != null;

	const handleSubmit = async () => {
		if (!canSubmit || !resolved) return;
		try {
			await onSubmit({ comment: comment.trim(), target: resolved });
		} catch (error) {
			// User-facing errors are the caller's responsibility (we toast in
			// DiffPane's submit path). Catch here so a rejection doesn't leak
			// as an unhandled promise out of the form's synchronous handlers.
			console.error("[AgentCommentComposer] submit failed", error);
		}
	};

	return (
		<form
			className={cn(
				"diff-comment mx-3 my-1.5 overflow-hidden rounded-lg border border-border/80 bg-popover text-popover-foreground",
				"shadow-[0_4px_16px_-4px_rgba(0,0,0,0.12),0_2px_4px_-2px_rgba(0,0,0,0.06)]",
			)}
			onSubmit={(e) => {
				e.preventDefault();
				handleSubmit();
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape") {
					e.stopPropagation();
					onCancel();
				}
				if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
					e.preventDefault();
					handleSubmit();
				}
			}}
		>
			<div className="flex items-center justify-between px-3 pt-2 pb-1">
				<span className="min-w-0 truncate text-[11px] font-medium tracking-tight text-muted-foreground">
					{contextLabel}
				</span>
				<span className="text-[10px] tracking-tight text-muted-foreground/70">
					<Trans>esc to dismiss</Trans>
				</span>
			</div>

			<div className="px-3 pb-2">
				<textarea
					ref={textareaRef}
					value={comment}
					readOnly={submitting}
					onChange={(e) => onCommentChange(e.target.value, value)}
					placeholder={resolvedPlaceholder}
					rows={3}
					className={cn(
						"block w-full resize-none bg-transparent text-[13px] leading-snug text-foreground",
						"placeholder:text-muted-foreground/60",
						"focus:outline-none focus-visible:outline-none",
					)}
				/>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/30 px-2.5 py-1.5">
				<AgentSessionPicker
					workspaceId={workspaceId}
					value={value}
					onValueChange={(next) => {
						if (!submitting) onValueChange(next);
					}}
					sessions={sessions}
					configs={configs}
				/>
				<div className="ml-auto flex items-center gap-1">
					<Button
						type="button"
						size="xs"
						variant="ghost"
						onClick={onCancel}
						disabled={submitting}
						className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
					>
						<Trans>Cancel</Trans>
					</Button>
					<Button
						type="submit"
						size="xs"
						disabled={!canSubmit}
						className={cn(
							"h-7 gap-1.5 px-2.5 text-[11px] font-medium",
							"bg-primary text-primary-foreground hover:bg-primary/90",
							"disabled:opacity-40",
						)}
					>
						{submitting ? (
							<SpinningIcon
								icon={LuLoaderCircle}
								className="size-3 animate-spin"
							/>
						) : null}
						<span>
							{submitting
								? t({
										message: "Sending…",
									})
								: resolvedSubmitLabel}
						</span>
						{submitting ? null : <KbdEnter />}
					</Button>
				</div>
			</div>
		</form>
	);
}

const IS_MAC =
	typeof navigator !== "undefined" &&
	navigator.platform.toLowerCase().includes("mac");

function KbdEnter() {
	return (
		<span
			className={cn(
				"inline-flex h-4 items-center gap-0.5 rounded-[3px] border border-primary-foreground/20 bg-primary-foreground/10 px-1",
				"text-[9px] font-medium leading-none text-primary-foreground/85",
			)}
		>
			<span>{IS_MAC ? "⌘" : "Ctrl"}</span>
			<LuCornerDownLeft className="size-2.5" strokeWidth={2.5} />
		</span>
	);
}
