import type { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import type { SwitchSignInTarget } from "../../components/AddAccountDialog";
import type { StorageChoice } from "../../components/TokenStorage";

type HostClient = ReturnType<typeof getHostServiceClientByUrl>;
type Client = {
	usage: Pick<
		HostClient["usage"],
		"addLocalClaudeToken" | "removeAccount" | "quota"
	>;
	agentRouter: Pick<HostClient["agentRouter"], "addClaudeToken" | "setDefault">;
};

export async function saveClaudeToken({
	client,
	token,
	label,
	storage,
	target,
	firstAccount,
}: {
	client: Client;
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
	if (!target?.reconnecting || target.managed) {
		const { account } = await client.agentRouter.addClaudeToken.mutate({
			token,
			label,
		});
		const takesDefault = !!target && !target.reconnecting;
		const defaultError = takesDefault
			? await settle(client.agentRouter.setDefault.mutate({ id: account.id }))
			: null;
		return {
			movedDefault: takesDefault && !defaultError,
			defaultError,
			removeError: null,
		};
	}
	return replaceLocalWithManaged({ client, token, label, target });
}

async function replaceLocalWithManaged({
	client,
	token,
	label,
	target,
}: {
	client: Client;
	token: string;
	label: string;
	target: SwitchSignInTarget;
}) {
	const readOldLogin = async (forceRefresh: boolean) =>
		(await client.usage.quota.query({ forceRefresh })).find(
			(login) =>
				login.agent === "claude" && login.selection === target.selection,
		) ?? null;
	const pointer = await readOldLogin(false).then(
		(login) => login?.isDefault ?? false,
		() => true,
	);
	const wasDefault = !!target.isDefault && pointer;
	const { account } = await client.agentRouter.addClaudeToken.mutate({
		token,
		label,
		keepDefault: !wasDefault,
	});
	const defaultError = wasDefault
		? await settle(client.agentRouter.setDefault.mutate({ id: account.id }))
		: null;
	const selection = target.selection;
	const removeError =
		selection === null || defaultError
			? null
			: await settle(
					readOldLogin(true).then((login) =>
						login && SIGNED_OUT.has(login.status)
							? client.usage.removeAccount.mutate({
									agent: "claude",
									selection,
								})
							: null,
					),
				);
	return {
		movedDefault: wasDefault && !defaultError,
		defaultError,
		removeError,
	};
}

const SIGNED_OUT = new Set(["signed_out", "token_expired"]);

function settle(step: Promise<unknown>): Promise<unknown> {
	return step.then(
		() => null,
		(error: unknown) => error,
	);
}
