import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { useState } from "react";

const NAME_MAX = 64;

export function CustomLaneForm({
	initialName,
	onSubmit,
	onCancel,
}: {
	initialName: string | null;
	onSubmit: (name: string) => void;
	onCancel: () => void;
}) {
	const { t } = useLingui();
	const [draft, setDraft] = useState(initialName ?? "");
	const isRename = initialName !== null;
	const name = draft.trim();

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (name) onSubmit(name);
			}}
		>
			<DialogHeader>
				<DialogTitle>
					{isRename ? (
						<Trans>Rename section</Trans>
					) : (
						<Trans>New section</Trans>
					)}
				</DialogTitle>
				<DialogDescription>
					<Trans>Holds projects, workspaces, and sessions</Trans>
				</DialogDescription>
			</DialogHeader>

			<Input
				autoFocus
				value={draft}
				maxLength={NAME_MAX}
				placeholder={t({ message: "Section name" })}
				aria-label={t({ message: "Section name" })}
				onChange={(event) => setDraft(event.target.value)}
				className="my-4"
			/>

			<DialogFooter>
				<Button type="button" variant="ghost" onClick={onCancel}>
					<Trans>Cancel</Trans>
				</Button>
				<Button type="submit" disabled={!name}>
					{isRename ? <Trans>Save</Trans> : <Trans>Create section</Trans>}
				</Button>
			</DialogFooter>
		</form>
	);
}
