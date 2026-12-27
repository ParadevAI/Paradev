import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { useState } from "react";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { routerAccountId } from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";

const LABEL_MAX = 80;

export function RenameAccountDialog({
	hostUrl,
	account,
	onOpenChange,
	onRenamed,
}: {
	hostUrl: string;
	account: UsageAccount | null;
	onOpenChange: (open: boolean) => void;
	onRenamed: () => void;
}) {
	const id = account ? routerAccountId(account) : null;
	return (
		<Dialog open={id !== null} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-sm">
				{account && id && (
					<RenameForm
						key={id}
						hostUrl={hostUrl}
						id={id}
						account={account}
						onCancel={() => onOpenChange(false)}
						onRenamed={onRenamed}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}

function RenameForm({
	hostUrl,
	id,
	account,
	onCancel,
	onRenamed,
}: {
	hostUrl: string;
	id: string;
	account: UsageAccount;
	onCancel: () => void;
	onRenamed: () => void;
}) {
	const { t } = useLingui();
	const providerLabel = QUOTA_AGENT_LABELS[account.agent];
	const [draft, setDraft] = useState(account.label ?? "");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const save = async () => {
		setSaving(true);
		setError(null);
		try {
			await getHostServiceClientByUrl(hostUrl).agentRouter.rename.mutate({
				id,
				label: draft.trim() || null,
			});
			onRenamed();
		} catch (cause) {
			setError(
				isMissingProcedureError(cause)
					? t({
							message: "Update Paradev on this computer to rename accounts.",
						})
					: errorMessage(cause),
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<DialogHeader>
				<DialogTitle>
					<Trans>Rename account</Trans>
				</DialogTitle>
				<DialogDescription className="truncate">
					{[providerLabel, account.email ?? account.sourceLabel]
						.filter(Boolean)
						.join(" · ")}
				</DialogDescription>
			</DialogHeader>
			<Input
				autoFocus
				value={draft}
				maxLength={LABEL_MAX}
				placeholder={providerLabel}
				aria-label={t({ message: "Account name" })}
				onChange={(event) => setDraft(event.target.value)}
				className="mt-4"
			/>
			<p className="mt-1.5 text-xs text-muted-foreground">
				<Trans>Leave empty to use the default name.</Trans>
			</p>
			{error && <p className="mt-2 text-sm text-destructive">{error}</p>}
			<DialogFooter className="mt-4">
				<Button
					type="button"
					variant="ghost"
					onClick={onCancel}
					disabled={saving}
				>
					<Trans>Cancel</Trans>
				</Button>
				<Button
					type="submit"
					disabled={saving || draft.trim() === (account.label ?? "")}
				>
					<Trans>Save</Trans>
				</Button>
			</DialogFooter>
		</form>
	);
}
