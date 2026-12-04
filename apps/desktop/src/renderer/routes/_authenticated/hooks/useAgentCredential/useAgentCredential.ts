import { isManualSignIn } from "@superset/shared/agent-credentials";
import { useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

/** How the dialog is showing the credential; not every one of these is stored. */
export type CloudAuthMethod = "subscription" | "api_key" | "custom" | "manual";
/** Only providers a credential row can actually hold: one value plus a base URL. */
export type CustomProvider = "gateway";

export interface CloudAuthState {
	method: CloudAuthMethod;
	subscriptionConnected: boolean;
	apiKeySaved: boolean;
	customProvider: CustomProvider | null;
	customSaved: boolean;
	/** The person's own tooling keeps the agent signed in; nothing is stored or injected. */
	manualOn: boolean;
}

export interface SaveCredentialInput {
	kind: "subscription" | "api_key";
	value: string;
	baseUrl?: string;
	accountLabel?: string;
	provider?: "gateway";
}

/**
 * A stored credential read back as the shape the dialog renders. Only the
 * saved provider makes a credential custom — a plain key pointed at a
 * compatible endpoint is still the API key option.
 */
function methodOf(credential: {
	kind: "subscription" | "api_key";
	provider: string | null;
}): CloudAuthMethod {
	if (isManualSignIn(credential)) return "manual";
	if (credential.kind === "subscription") return "subscription";
	return credential.provider ? "custom" : "api_key";
}

/** A row of `agentCredential.list` as the state the dialog renders. */
export function cloudAuthStateOf(
	credential: {
		kind: "subscription" | "api_key";
		provider: string | null;
	} | null,
): CloudAuthState {
	const stored = credential ? methodOf(credential) : null;
	return {
		method: stored ?? "subscription",
		subscriptionConnected: stored === "subscription",
		apiKeySaved: stored === "api_key",
		customProvider: credential?.provider === "gateway" ? "gateway" : null,
		customSaved: stored === "custom",
		manualOn: stored === "manual",
	};
}

export function useAgentCredential(
	presetId: string,
	{ enabled = true }: { enabled?: boolean } = {},
) {
	const utils = cloudTrpc.useUtils();
	const query = cloudTrpc.agentCredential.list.useQuery(undefined, { enabled });
	const credential = query.data?.find((row) => row.agent === presetId) ?? null;
	const stored = credential ? methodOf(credential) : null;

	// The radio can move before anything is saved, so the chosen method is
	// local until a save lands and the stored one takes over again.
	const [chosen, setChosen] = useState<CloudAuthMethod | null>(null);
	const method = chosen ?? stored ?? "subscription";

	const invalidate = () => utils.agentCredential.list.invalidate();
	const save = cloudTrpc.agentCredential.set.useMutation({
		onSuccess: () => {
			setChosen(null);
			return invalidate();
		},
	});
	const remove = cloudTrpc.agentCredential.remove.useMutation({
		onSuccess: () => invalidate(),
	});
	const manual = cloudTrpc.agentCredential.setManual.useMutation({
		onSuccess: async () => {
			await invalidate();
			setChosen(null);
		},
	});

	const state: CloudAuthState = { ...cloudAuthStateOf(credential), method };

	return {
		state,
		accountLabel: credential?.accountLabel ?? null,
		isLoading: query.isLoading,
		chooseMethod: setChosen,
		save: (input: SaveCredentialInput) =>
			save.mutateAsync({ agent: presetId, ...input }),
		signedIn: () => {
			setChosen(null);
			return invalidate();
		},
		disconnect: () => remove.mutateAsync({ agent: presetId }),
		removing: remove.isPending,
		setManual: () =>
			manual.mutateAsync({ agent: presetId as "claude" | "codex" }),
		settingManual: manual.isPending,
	};
}

export function isConfigured(state: CloudAuthState): boolean {
	return (
		state.subscriptionConnected ||
		state.apiKeySaved ||
		state.customSaved ||
		state.manualOn
	);
}
