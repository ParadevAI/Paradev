import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { AgentCredential } from "@/screens/(authenticated)/hooks/useAgentCredentials";
import type { CredentialKind } from "../../components/CredentialForm";
import { keepsRunningAgents } from "../../utils/keepsRunningAgents";

/**
 * The steps of one sign-in in the sheet: save it, read the account back, then
 * give it to the workspace that asked for it or offer to restart the others.
 */
export function useAccountSignIn({
	agentId,
	workspaceId,
	current,
	saveCredential,
	reread,
	applySignIn,
	describeError,
	onApplied,
}: {
	agentId: string;
	/** The cloud workspace whose signed-out agent opened the sheet. */
	workspaceId: string | undefined;
	current: AgentCredential | undefined;
	saveCredential: (kind: CredentialKind, value: string) => Promise<unknown>;
	reread: () => Promise<AgentCredential[] | undefined>;
	applySignIn: (workspaceId: string) => Promise<void>;
	describeError: (error: unknown) => string;
	onApplied: () => void;
}) {
	const [signingIn, setSigningIn] = useState(false);
	const [withApiKey, setWithApiKey] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [offersRestart, setOffersRestart] = useState(false);
	const [restartedIds, setRestartedIds] = useState<ReadonlySet<string>>(
		new Set(),
	);
	const pending = useRef(false);

	const { mutate, status } = useMutation({
		mutationFn: applySignIn,
		networkMode: "always",
	});
	// Passed per call, so a sheet that was closed meanwhile does not go back again.
	const apply = () => {
		if (workspaceId) mutate(workspaceId, { onSuccess: onApplied });
	};

	const signedIn = async () => {
		const accounts = await reread();
		if (workspaceId) {
			apply();
			return;
		}
		const saved = accounts?.find((row) => row.agent === agentId);
		setSigningIn(false);
		setWithApiKey(false);
		if (current && !(saved && keepsRunningAgents(current, saved))) {
			setOffersRestart(true);
			setRestartedIds(new Set());
		}
	};

	// Not a mutation: React Query would keep the secret in its cache as variables.
	const save = async (kind: CredentialKind, value: string) => {
		if (pending.current) return;
		pending.current = true;
		setSigningIn(true);
		setSaving(true);
		setError(null);
		try {
			await saveCredential(kind, value);
			await signedIn();
		} catch (cause) {
			setError(describeError(cause));
		} finally {
			pending.current = false;
			setSaving(false);
		}
	};

	return {
		signingIn,
		withApiKey,
		saving,
		error,
		offersRestart,
		restartedIds,
		applyStatus: status,
		apply,
		save,
		signedIn,
		startSignIn: () => setSigningIn(true),
		switchMethod: () => {
			setError(null);
			setWithApiKey((shown) => !shown);
		},
		restarted: (id: string) => setRestartedIds((ids) => new Set(ids).add(id)),
		withdrawRestart: () => setOffersRestart(false),
	};
}
