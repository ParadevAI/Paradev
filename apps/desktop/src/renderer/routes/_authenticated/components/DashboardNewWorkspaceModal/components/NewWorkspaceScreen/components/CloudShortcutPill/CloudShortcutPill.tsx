import { Trans, useLingui } from "@lingui/react/macro";
import { LuX } from "react-icons/lu";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";

interface CloudShortcutPillProps {
	locked: boolean;
	disabled?: boolean;
	onSelect: () => void;
	onDismiss: () => void;
}

export function CloudShortcutPill({
	locked,
	disabled,
	onSelect,
	onDismiss,
}: CloudShortcutPillProps) {
	const { t } = useLingui();
	return (
		<div className="mx-auto inline-flex min-h-7 max-w-full items-center rounded-lg bg-muted/60 text-xs">
			<button
				type="button"
				disabled={disabled}
				onClick={onSelect}
				title={t({
					message:
						"Paradev Cloud keeps your coding agents working after you close your laptop.",
				})}
				className="inline-flex min-h-7 min-w-0 items-center gap-1.5 rounded-l-lg pr-1 pl-2.5 text-foreground/90 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
			>
				<CloudGlyph className="size-3.5 shrink-0 text-muted-foreground" />
				<span className="truncate underline decoration-current/50 underline-offset-2">
					<Trans>Run in Cloud</Trans>
				</span>
				{locked && (
					<span className="rounded bg-foreground/[0.07] px-1 text-[10px] font-medium leading-3.5 text-muted-foreground">
						<Trans>Pro</Trans>
					</span>
				)}
			</button>
			<button
				type="button"
				onClick={onDismiss}
				aria-label={t({ message: "Hide Run in Cloud shortcut" })}
				className="flex size-6 shrink-0 items-center justify-center rounded-r-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
			>
				<LuX className="size-3.5" aria-hidden="true" />
			</button>
		</div>
	);
}
