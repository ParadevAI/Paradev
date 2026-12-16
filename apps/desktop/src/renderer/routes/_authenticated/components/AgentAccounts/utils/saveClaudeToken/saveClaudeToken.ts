import type { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import type { SwitchSignInTarget } from "../../components/AddAccountDialog";
import type { StorageChoice } from "../../components/TokenStorage";

type HostClient = ReturnType<typeof getHostServiceClientByUrl>;

export async function saveClaudeToken({
	client,
	token,
	label,
	storage,
	target,
	firstAccount,
}: {
	client: {
		usage: Pick<HostClient["usage"], "addLocalClaudeToken" | "removeAccount">;
		agentRouter: Pick<
			HostClient["agentRouter"],
			"addClaudeToken" | "setDefault"
		>;
	};
	token: string;
	label: string;
	storage: StorageChoice;
	target: SwitchSignInTarget | null;
	firstAccount: boolean;
}): Promise<{
	movedDefault: boolean;
	defaultError: unknown;
	removeError: unknown;
}> {
	const replacedProfile =
		target?.localSetupToken && storage === "local" ? target.selection : null;
	if (storage === "local") {
		await client.usage.addLocalClaudeToken.mutate({
			token,
			label,
			makeDefault: firstAccount || (!!target && !replacedProfile),
			...(replacedProfile ? { replace: replacedProfile } : {}),
		});
		return {
			movedDefault: !!target && !replacedProfile,
			defaultError: null,
			removeError: null,
		};
	}
	const { account } = await client.agentRouter.addClaudeToken.mutate({
		token,
		label,
	});
	const replacesLocal = !!target?.reconnecting && !target.managed;
	const takesDefault = replacesLocal
		? !!target?.isDefault
		: !!target && !target.reconnecting;
	const defaultError = takesDefault
		? await settle(client.agentRouter.setDefault.mutate({ id: account.id }))
		: null;
	const removeError =
		replacesLocal && target?.selection
			? await settle(
					client.usage.removeAccount.mutate({
						agent: "claude",
						selection: target.selection,
					}),
				)
			: null;
	return {
		movedDefault: takesDefault && !defaultError,
		defaultError,
		removeError,
	};
}

function settle(step: Promise<unknown>): Promise<unknown> {
	return step.then(
		() => null,
		(error: unknown) => error,
	);
}
