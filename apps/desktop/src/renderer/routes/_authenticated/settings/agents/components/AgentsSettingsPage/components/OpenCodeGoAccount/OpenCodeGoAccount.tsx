import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { Skeleton } from "@superset/ui/skeleton";
import { useId, useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { SettingsRow } from "renderer/routes/_authenticated/settings/components/SettingsRow";

export function OpenCodeGoAccount() {
	const { t } = useLingui();
	const inputId = useId();
	const errorId = useId();
	const utils = cloudTrpc.useUtils();
	const [key, setKey] = useState("");
	const [error, setError] = useState<string | null>(null);
	const credentials = cloudTrpc.agentCredential.list.useQuery();
	const connected = credentials.data?.some((row) => row.agent === "opencode");

	const refresh = () => utils.agentCredential.list.invalidate();

	const save = cloudTrpc.agentCredential.set.useMutation({
		onMutate: () => setError(null),
		onSuccess: () => setKey(""),
		onError: (cause) => setError(errorMessage(cause)),
		onSettled: refresh,
	});
	const remove = cloudTrpc.agentCredential.remove.useMutation({
		onMutate: () => setError(null),
		onError: (cause) => setError(errorMessage(cause)),
		onSettled: refresh,
	});

	if (credentials.isPending) {
		return <Skeleton className="h-9 w-48" />;
	}
	if (credentials.isError && !credentials.data) {
		return (
			<SettingsRow
				label={t({ message: "OpenCode Go" })}
				hint={
					<span className="text-destructive">
						{errorMessage(credentials.error)}
					</span>
				}
			>
				<Button
					variant="outline"
					size="sm"
					disabled={credentials.isFetching}
					onClick={() => credentials.refetch()}
				>
					<Trans>Retry</Trans>
				</Button>
			</SettingsRow>
		);
	}

	if (connected) {
		return (
			<div className="space-y-1">
				<SettingsRow
					label={t({ message: "OpenCode Go" })}
					hint={<Trans>Connected</Trans>}
				>
					<Button
						variant="outline"
						size="sm"
						disabled={remove.isPending}
						onClick={() => remove.mutate({ agent: "opencode" })}
					>
						<Trans>Remove</Trans>
					</Button>
				</SettingsRow>
				{error && (
					<p role="alert" className="text-xs text-destructive">
						{error}
					</p>
				)}
			</div>
		);
	}

	const trimmed = key.trim();
	const canSave = trimmed.length > 0 && !save.isPending;

	return (
		<div className="space-y-1">
			<SettingsRow
				label={t({ message: "OpenCode Go" })}
				hint={
					<Trans>
						Add an API key from OpenCode Console to use OpenCode Go in cloud
						workspaces.
					</Trans>
				}
			>
				<form
					className="flex items-center gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						if (canSave)
							save.mutate({
								agent: "opencode",
								kind: "api_key",
								value: trimmed,
							});
					}}
				>
					<Input
						id={inputId}
						aria-label={t({ message: "Key" })}
						type="password"
						autoComplete="off"
						readOnly={save.isPending}
						aria-invalid={error ? true : undefined}
						aria-describedby={error ? errorId : undefined}
						value={key}
						onChange={(event) => {
							setKey(event.target.value);
							setError(null);
						}}
						className="h-8 w-64 text-sm"
					/>
					<Button type="submit" size="sm" disabled={!canSave}>
						{save.isPending ? <Trans>Saving…</Trans> : <Trans>Add key</Trans>}
					</Button>
				</form>
			</SettingsRow>
			{error && (
				<p id={errorId} role="alert" className="text-xs text-destructive">
					{error}
				</p>
			)}
		</div>
	);
}
