import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { useState } from "react";

interface GroupSettingsDialogProps {
	title: string;
	onOpenChange: (open: boolean) => void;
	onRename: (title: string) => void;
	/** Resolves to whether the group is gone. */
	onDelete: () => Promise<boolean>;
}

/** What a group's owner may do to it: rename it, or delete it for everyone. */
export function GroupSettingsDialog({
	title,
	onOpenChange,
	onRename,
	onDelete,
}: GroupSettingsDialogProps) {
	const { t } = useLingui();
	const [name, setName] = useState(title);
	const [isConfirming, setConfirming] = useState(false);
	const [isDeleting, setDeleting] = useState(false);
	const renamed = name.trim();
	return (
		<Dialog open onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>
						<Trans>Edit group</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>Rename the group, or delete it for everyone.</Trans>
					</DialogDescription>
				</DialogHeader>
				<form
					className="flex gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						if (!renamed || renamed === title) return;
						onRename(renamed);
						onOpenChange(false);
					}}
				>
					<Input
						autoFocus
						value={name}
						maxLength={60}
						aria-label={t({ message: "Group name" })}
						onChange={(event) => setName(event.target.value)}
					/>
					<Button
						type="submit"
						variant="outline"
						disabled={!renamed || renamed === title}
					>
						<Trans>Rename</Trans>
					</Button>
				</form>
				{isConfirming ? (
					<div className="flex flex-col gap-2 rounded-lg border border-border p-3">
						<p className="text-muted-foreground text-sm">
							<Trans>
								This deletes the group and its messages for everyone in it. It
								cannot be undone.
							</Trans>
						</p>
						<div className="flex justify-end gap-2">
							<Button
								size="sm"
								variant="ghost"
								disabled={isDeleting}
								onClick={() => setConfirming(false)}
							>
								<Trans>Cancel</Trans>
							</Button>
							<Button
								size="sm"
								variant="destructive"
								disabled={isDeleting}
								onClick={() => {
									setDeleting(true);
									void onDelete().finally(() => setDeleting(false));
								}}
							>
								<Trans>Delete</Trans>
							</Button>
						</div>
					</div>
				) : (
					<Button
						variant="ghost"
						className="justify-start text-destructive hover:text-destructive"
						onClick={() => setConfirming(true)}
					>
						<Trans>Delete group</Trans>
					</Button>
				)}
			</DialogContent>
		</Dialog>
	);
}
