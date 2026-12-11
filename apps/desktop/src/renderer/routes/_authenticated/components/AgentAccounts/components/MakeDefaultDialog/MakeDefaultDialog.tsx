import { Plural, Trans } from "@lingui/react/macro";
import {
	AlertDialog,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	EnterEnabledAlertDialogContent,
} from "@superset/ui/alert-dialog";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import { useId, useState } from "react";

export interface MakeDefaultPrompt {
	/** "Claude Code" / "Codex". */
	providerLabel: string;
	accountLabel: string;
	/** Running agent sessions that still use the previous account. */
	runningCount: number;
}

export function MakeDefaultDialog({
	prompt,
	onCancel,
	onConfirm,
}: {
	/** null keeps the dialog closed. */
	prompt: MakeDefaultPrompt | null;
	onCancel: () => void;
	onConfirm: (restartRunning: boolean) => void;
}) {
	const restartId = useId();
	const [restartRunning, setRestartRunning] = useState(false);
	// Radix animates the dialog out after `prompt` clears; keep the last one so the exit frames keep their text.
	const [shown, setShown] = useState(prompt);
	if (prompt !== null && prompt !== shown) {
		setShown(prompt);
		setRestartRunning(false);
	}
	const providerLabel = shown?.providerLabel ?? "";
	const accountLabel = shown?.accountLabel ?? "";
	const runningCount = shown?.runningCount ?? 0;

	return (
		<AlertDialog
			open={prompt !== null}
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
		>
			<EnterEnabledAlertDialogContent className="max-w-[400px] gap-0 p-0">
				<AlertDialogHeader className="px-4 pt-4 pb-2">
					<AlertDialogTitle className="font-medium">
						<Trans>Make {accountLabel} the default?</Trans>
					</AlertDialogTitle>
					<AlertDialogDescription>
						<Trans>New {providerLabel} agents will use this account.</Trans>
					</AlertDialogDescription>
				</AlertDialogHeader>
				{runningCount > 0 && (
					<div className="flex items-start gap-2 px-4 pt-1 pb-2">
						<Checkbox
							id={restartId}
							className="mt-0.5"
							checked={restartRunning}
							onCheckedChange={(checked) => setRestartRunning(checked === true)}
						/>
						<label
							htmlFor={restartId}
							className="text-xs leading-relaxed text-muted-foreground"
						>
							{/* Plain-string plural branches: JSX branches extract as opaque placeholders. */}
							<Plural
								value={runningCount}
								one="Restart the running agent on it now. The session picks its conversation back up."
								other="Restart # running agents on it now. Each session picks its conversation back up."
							/>
						</label>
					</div>
				)}
				<AlertDialogFooter className="flex-row justify-end gap-2 px-4 pt-2 pb-4">
					<Button
						variant="ghost"
						size="sm"
						className="h-7 px-3 text-xs"
						onClick={onCancel}
					>
						<Trans>Cancel</Trans>
					</Button>
					<Button
						size="sm"
						className="h-7 px-3 text-xs"
						onClick={() => onConfirm(runningCount > 0 && restartRunning)}
					>
						<Trans>Make default</Trans>
					</Button>
				</AlertDialogFooter>
			</EnterEnabledAlertDialogContent>
		</AlertDialog>
	);
}
