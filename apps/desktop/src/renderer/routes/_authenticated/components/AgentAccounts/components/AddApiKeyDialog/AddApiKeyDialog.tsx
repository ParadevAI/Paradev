import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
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
import { Label } from "@superset/ui/label";
import { useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import type { ManagedAgent } from "../../utils/visibleQuotaAgents";

export function AddApiKeyDialog({
	hostUrl,
	agent,
	providerLabel,
	open,
	onOpenChange,
	onAdded,
}: {
	hostUrl: string;
	agent: ManagedAgent;
	providerLabel: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onAdded: () => void;
}) {
	const { t } = useLingui();
	const [key, setKey] = useState("");
	const [label, setLabel] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const close = (next: boolean) => {
		if (!next) {
			setKey("");
			setLabel("");
			setError(null);
		}
		onOpenChange(next);
	};

	const save = async () => {
		setSaving(true);
		setError(null);
		try {
			await getHostServiceClientByUrl(hostUrl).agentRouter.addApiKey.mutate({
				agent,
				key: key.trim(),
				label: label.trim() || null,
			});
			onAdded();
			close(false);
		} catch (cause) {
			setError(errorMessage(cause));
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={close}>
			<DialogContent className="max-w-sm">
				<DialogHeader>
					<DialogTitle>
						<Trans>Add a {providerLabel} API key</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>
							Paradev keeps the key encrypted and never shows it again.
						</Trans>
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-3">
					<div className="space-y-1.5">
						<Label htmlFor="router-api-key">
							<Trans>Key</Trans>
						</Label>
						<Input
							id="router-api-key"
							type="password"
							autoComplete="off"
							value={key}
							onChange={(event) => setKey(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="router-api-key-label">
							<Trans>Name (optional)</Trans>
						</Label>
						<Input
							id="router-api-key-label"
							value={label}
							placeholder={t({ message: "Work" })}
							onChange={(event) => setLabel(event.target.value)}
						/>
					</div>
					{error && <p className="text-sm text-destructive">{error}</p>}
				</div>
				<DialogFooter>
					<Button variant="ghost" onClick={() => close(false)}>
						<Trans>Cancel</Trans>
					</Button>
					<Button disabled={saving || key.trim().length < 8} onClick={save}>
						<Trans>Add key</Trans>
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
