import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@superset/ui/sheet";
import { useId, useState } from "react";

export function AgySubscriptionDialog({
	open,
	onOpenChange,
	onAdd,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onAdd: (label: string | null) => Promise<void>;
}) {
	const { t } = useLingui();
	const labelId = useId();
	const [label, setLabel] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const close = (next: boolean) => {
		if (!next) {
			setLabel("");
			setError(null);
		}
		onOpenChange(next);
	};

	const add = async () => {
		setSaving(true);
		setError(null);
		try {
			await onAdd(label.trim() || null);
			close(false);
		} catch (cause) {
			setError(errorMessage(cause));
		} finally {
			setSaving(false);
		}
	};

	return (
		<Sheet open={open} onOpenChange={(next) => !saving && close(next)}>
			<SheetContent className="w-full overflow-y-auto p-5 sm:max-w-xl">
				<SheetHeader className="p-0 pr-6">
					<SheetTitle>
						<Trans>Add Antigravity subscription</Trans>
					</SheetTitle>
					<SheetDescription>
						<Trans>
							Paradev copies the Google sign-in of Antigravity on this Mac and
							keeps it encrypted. Antigravity agents in cloud workspaces then
							use your plan.
						</Trans>
					</SheetDescription>
				</SheetHeader>
				<div className="space-y-3">
					<p className="text-sm text-muted-foreground">
						<Trans>
							Not signed in, or signed out? Run{" "}
							<code className="font-mono">agy</code> in a terminal and sign in
							with Google first.
						</Trans>
					</p>
					<div className="space-y-1.5">
						<Label htmlFor={labelId}>
							<Trans>Name (optional)</Trans>
						</Label>
						<Input
							id={labelId}
							maxLength={100}
							value={label}
							placeholder={t({ message: "Work" })}
							onChange={(event) => setLabel(event.target.value)}
						/>
					</div>
					{error && <p className="text-sm text-destructive">{error}</p>}
				</div>
				<SheetFooter className="mt-auto border-t px-0 pb-0">
					<Button
						variant="ghost"
						disabled={saving}
						onClick={() => close(false)}
					>
						<Trans>Cancel</Trans>
					</Button>
					<Button disabled={saving} onClick={add}>
						<Trans>Add subscription</Trans>
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
