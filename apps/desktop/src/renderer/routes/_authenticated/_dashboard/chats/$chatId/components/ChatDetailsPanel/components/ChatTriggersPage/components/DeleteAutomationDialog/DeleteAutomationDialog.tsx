import { Trans } from "@lingui/react/macro";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@superset/ui/alert-dialog";
import { useState } from "react";

interface DeleteAutomationDialogProps {
	/** The automation to delete, or null when the dialog is closed. */
	name: string | null;
	onCancel: () => void;
	onConfirm: () => void;
}

/** Asks before a Dev's automation is deleted. */
export function DeleteAutomationDialog({
	name,
	onCancel,
	onConfirm,
}: DeleteAutomationDialogProps) {
	const [shown, setShown] = useState(name);
	if (name !== null && name !== shown) setShown(name);
	const title = shown ?? "";
	return (
		<AlertDialog
			open={name !== null}
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						<Trans>Delete {title}?</Trans>
					</AlertDialogTitle>
					<AlertDialogDescription>
						<Trans>
							The Dev no longer runs it. To only stop it for a while, pause it.
						</Trans>
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>
						<Trans>Cancel</Trans>
					</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={onConfirm}>
						<Trans>Delete</Trans>
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
