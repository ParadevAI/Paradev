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
import { useRef, useState } from "react";

export interface SharedApp {
	name: string;
	displayName: string;
	/** Every account the Dev can then use; an app that needs none has no list. */
	accounts?: { id: string; label: string }[];
}

interface ShareAccessDialogProps {
	/** The app to turn on, or null when the dialog is closed. */
	app: SharedApp | null;
	devName: string;
	onCancel: () => void;
	onConfirm: (app: SharedApp) => void;
}

/** Says, before a member turns on their own access for a group's Dev, that everyone in the group and its triggers can then use it. */
export function ShareAccessDialog({
	app,
	devName,
	onCancel,
	onConfirm,
}: ShareAccessDialogProps) {
	const [shown, setShown] = useState(app);
	if (app !== null && app !== shown) setShown(app);
	const appName = shown?.displayName ?? "";
	// The dialog has no trigger of its own to give the focus back to.
	const openedFrom = useRef<Element | null>(null);
	const accounts = shown?.accounts ?? [];
	return (
		<AlertDialog
			open={app !== null}
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
		>
			<AlertDialogContent
				onOpenAutoFocus={() => {
					openedFrom.current = document.activeElement;
				}}
				onCloseAutoFocus={() => {
					if (openedFrom.current instanceof HTMLElement)
						openedFrom.current.focus();
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle>
						<Trans>Let everyone here use your {appName}?</Trans>
					</AlertDialogTitle>
					<AlertDialogDescription>
						{shown?.name === "paradev" ? (
							<Trans>
								Everyone in this group can then have {devName} act as you in
								Paradev: on your computers, in your projects and on your bill.
								You or the group's owner can turn it off here.
							</Trans>
						) : (
							<Trans>
								Everyone in this group can then have {devName} act as you in{" "}
								{appName}: read what you can see there and make changes in your
								name. You or the group's owner can turn it off here.
							</Trans>
						)}{" "}
						<Trans>
							A trigger's event can start {devName} too, and it then also acts
							as you.
						</Trans>{" "}
						<Trans>People added to this group later can use it too.</Trans>
					</AlertDialogDescription>
					{accounts.length > 0 && (
						<div className="text-muted-foreground text-sm">
							<Trans>Your accounts it can use:</Trans>
							<ul className="list-disc pl-5 text-foreground">
								{accounts.map(({ id, label }) => (
									<li key={id} className="break-words">
										{label}
									</li>
								))}
							</ul>
						</div>
					)}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>
						<Trans>Cancel</Trans>
					</AlertDialogCancel>
					<AlertDialogAction
						onClick={() => {
							if (app) onConfirm(app);
						}}
					>
						<Trans>Turn on</Trans>
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
