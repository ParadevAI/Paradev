import { Plural, Trans } from "@lingui/react/macro";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	EnterEnabledAlertDialogContent,
} from "@superset/ui/alert-dialog";
import { Button } from "@superset/ui/button";
import { useState } from "react";

export function RestartAgentsDialog({
	count,
	onCancel,
	onConfirm,
}: {
	count: number | null;
	onCancel: () => void;
	onConfirm: () => void;
}) {
	// Radix animates the dialog out after `count` clears; keep the last one so the exit frames keep their text.
	const [shown, setShown] = useState(count);
	if (count !== null && count !== shown) setShown(count);

	return (
		<AlertDialog
			open={count !== null}
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
		>
			<EnterEnabledAlertDialogContent className="max-w-[400px] gap-0 p-0">
				<AlertDialogHeader className="px-4 pt-4 pb-2">
					<AlertDialogTitle className="font-medium">
						<Plural
							value={shown ?? 0}
							one="Restart # running agent?"
							other="Restart # running agents?"
						/>
					</AlertDialogTitle>
					<AlertDialogDescription>
						<Trans>
							Each agent starts again on the first account in your order that
							can take work. Its conversation continues. In a terminal, a turn
							that is in progress stops. A chat that is at work is not
							restarted.
						</Trans>
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter className="flex-row justify-end gap-2 px-4 pt-2 pb-4">
					<Button
						variant="ghost"
						size="sm"
						className="h-7 px-3 text-xs"
						onClick={onCancel}
					>
						<Trans>Cancel</Trans>
					</Button>
					<AlertDialogAction
						size="sm"
						className="h-7 px-3 text-xs"
						onClick={onConfirm}
					>
						<Trans>Restart</Trans>
					</AlertDialogAction>
				</AlertDialogFooter>
			</EnterEnabledAlertDialogContent>
		</AlertDialog>
	);
}
