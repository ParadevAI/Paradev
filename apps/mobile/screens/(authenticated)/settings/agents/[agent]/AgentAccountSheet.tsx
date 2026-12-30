import { Trans, useLingui } from "@lingui/react/macro";
import { isManualSignIn } from "@superset/shared/agent-credentials";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { SANDBOX_WAKE_QUERY_KEY } from "@/hooks/useSandboxAccess";
import { errorCopy } from "@/lib/errors";
import { HeaderToolbar } from "@/lib/navigation";
import { openUrl } from "@/lib/open-url";
import { apiClient } from "@/lib/trpc/client";
import { useAgentCredentials } from "@/screens/(authenticated)/hooks/useAgentCredentials";
import { signInAgent } from "@/screens/(authenticated)/utils/signInAgents";
import { credentialSummary } from "../utils/credentialSummary";
import { ChatgptSignIn } from "./components/ChatgptSignIn";
import { ConnectedAccount } from "./components/ConnectedAccount";
import {
	CredentialForm,
	type CredentialKind,
} from "./components/CredentialForm";
import { RestartWorkspaces } from "./components/RestartWorkspaces";
import { useChatgptDeviceSignIn } from "./hooks/useChatgptDeviceSignIn";
import { useRunningCloudWorkspaces } from "./hooks/useRunningCloudWorkspaces";
import { applySignIn } from "./utils/applySignIn";
import { keepsRunningAgents } from "./utils/keepsRunningAgents";

/** `workspace` is the cloud workspace whose signed-out agent opened the sheet. */
export function AgentAccountSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const queryClient = useQueryClient();
	const { agent: agentId, workspace: workspaceId } = useLocalSearchParams<{
		agent: string;
		workspace?: string;
	}>();
	const agent = signInAgent(agentId);
	const credentials = useAgentCredentials();
	const current = credentials.data?.find((row) => row.agent === agentId);
	const running = useRunningCloudWorkspaces();

	const [signingIn, setSigningIn] = useState(false);
	const [withApiKey, setWithApiKey] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [offersRestart, setOffersRestart] = useState(false);
	const [restartedIds, setRestartedIds] = useState<ReadonlySet<string>>(
		new Set(),
	);

	const apply = useMutation({
		mutationFn: applySignIn,
		networkMode: "always",
	});
	// Passed per call, so a sheet that was closed meanwhile does not go back again.
	const applyAndClose = (id: string) =>
		apply.mutate(id, { onSuccess: () => router.back() });

	const signedIn = async () => {
		const { data } = await credentials.refetch();
		if (workspaceId) {
			applyAndClose(workspaceId);
			return;
		}
		const saved = data?.find((row) => row.agent === agentId);
		setSigningIn(false);
		setWithApiKey(false);
		setOffersRestart(
			!!current && !!saved && !keepsRunningAgents(current, saved),
		);
	};

	const chatgpt = useChatgptDeviceSignIn({
		onConnected: () => {
			void Promise.resolve(WebBrowser.dismissBrowser()).catch(() => {});
			void signedIn();
		},
	});

	// Not a mutation: React Query would keep the secret in its cache as variables.
	const save = async (kind: CredentialKind, value: string) => {
		if (!agent) return;
		setSigningIn(true);
		setSaving(true);
		setError(null);
		try {
			await apiClient.agentCredential.set.mutate({
				agent: agent.id,
				kind,
				value,
			});
			await signedIn();
		} catch (cause) {
			setError(errorCopy(cause));
		} finally {
			setSaving(false);
		}
	};

	const remove = useMutation({
		mutationFn: (id: string) =>
			apiClient.agentCredential.remove.mutate({ agent: id }),
		networkMode: "always",
		onSuccess: () => {
			setOffersRestart(false);
			return credentials.refetch();
		},
		onError: (cause) =>
			Alert.alert(
				t({ message: "Could not remove the account" }),
				errorCopy(cause),
			),
	});

	const restart = useMutation({
		mutationFn: (id: string) =>
			apiClient.cloudWorkspace.restart.mutate(
				{ id },
				{ context: { skipBatch: true } },
			),
		networkMode: "always",
		onSuccess: (_, id) => {
			setRestartedIds((ids) => new Set(ids).add(id));
			return queryClient.invalidateQueries({
				queryKey: [...SANDBOX_WAKE_QUERY_KEY, id],
			});
		},
		onError: (cause) =>
			Alert.alert(
				t({ message: "Could not restart the workspace" }),
				errorCopy(cause),
			),
	});

	if (!agent) return null;
	const agentLabel = agent.label;

	const confirmRemove = () =>
		Alert.alert(
			t({ message: "Remove this account?" }),
			t({
				message: `Cloud workspaces can no longer use it to run ${agentLabel}.`,
			}),
			[
				{ style: "cancel", text: t({ message: "Cancel" }) },
				{
					style: "destructive",
					text: t({ message: "Remove" }),
					onPress: () => remove.mutate(agent.id),
				},
			],
		);

	const confirmRestart = ({ id, name }: { id: string; name: string }) =>
		Alert.alert(
			t({ message: `Restart ${name}?` }),
			t({ message: "This ends every terminal and agent in the workspace." }),
			[
				{ style: "cancel", text: t({ message: "Cancel" }) },
				{
					style: "destructive",
					text: t({ message: "Restart" }),
					onPress: () => restart.mutate(id),
				},
			],
		);

	const openSignInPage = () => {
		if (!chatgpt.code) return;
		const { userCode, verificationUrl } = chatgpt.code;
		void Clipboard.setStringAsync(userCode);
		WebBrowser.openBrowserAsync(verificationUrl).catch(() =>
			openUrl(verificationUrl),
		);
	};

	const signInForm = () => {
		const kind = withApiKey
			? "api_key"
			: agent.id === "claude"
				? "subscription"
				: null;
		return (
			<View className="gap-4">
				{kind ? (
					<CredentialForm
						key={kind}
						kind={kind}
						apiKey={agent.apiKey}
						saving={saving}
						error={error}
						onSubmit={(value) => void save(kind, value)}
					/>
				) : (
					<ChatgptSignIn
						userCode={chatgpt.code?.userCode ?? null}
						starting={chatgpt.starting}
						failure={chatgpt.failure}
						onStart={() => {
							setSigningIn(true);
							void chatgpt.start();
						}}
						onOpenSignInPage={openSignInPage}
					/>
				)}
				<Button
					variant="ghost"
					className="h-auto min-h-11"
					disabled={saving}
					onPress={() => {
						setError(null);
						chatgpt.cancel();
						setWithApiKey(!withApiKey);
					}}
				>
					<Text className="shrink text-center">
						{!withApiKey
							? t({ message: "Paste an API key instead" })
							: agent.id === "claude"
								? t({ message: "Paste a setup token" })
								: t({ message: "Sign in with ChatGPT" })}
					</Text>
				</Button>
			</View>
		);
	};

	const body = () => {
		if (workspaceId && !apply.isIdle) {
			return apply.isError ? (
				<>
					<Text accessibilityLiveRegion="polite">
						<Trans>
							You are signed in, but the workspace did not get the new sign-in.
						</Trans>
					</Text>
					<Button onPress={() => applyAndClose(workspaceId)}>
						<Text>
							<Trans>Try again</Trans>
						</Text>
					</Button>
				</>
			) : (
				<View
					className="flex-row items-center justify-center gap-2 py-8"
					accessibilityLiveRegion="polite"
				>
					<ActivityIndicator size="small" />
					<Text variant="muted">
						<Trans>Updating the workspace…</Trans>
					</Text>
				</View>
			);
		}
		if (!credentials.data) {
			return credentials.isError ? (
				<>
					<Text>
						<Trans>Could not load your agent accounts.</Trans>
					</Text>
					<Button
						variant="secondary"
						disabled={credentials.isFetching}
						onPress={() => void credentials.refetch()}
					>
						<Text>
							<Trans>Try again</Trans>
						</Text>
					</Button>
				</>
			) : (
				<ActivityIndicator className="py-8" />
			);
		}
		if (current && !signingIn && !workspaceId) {
			return (
				<>
					<ConnectedAccount
						manual={isManualSignIn(current)}
						summary={credentialSummary(current)}
						removing={remove.isPending}
						onChange={() => setSigningIn(true)}
						onRemove={confirmRemove}
					/>
					{offersRestart && running.length > 0 ? (
						<RestartWorkspaces
							workspaces={running}
							restartingId={
								restart.isPending ? (restart.variables ?? null) : null
							}
							restartedIds={restartedIds}
							onRestart={confirmRestart}
						/>
					) : null}
				</>
			);
		}
		return (
			<>
				<Text variant="muted">
					{current && isManualSignIn(current) ? (
						<Trans>
							Manual mode is on. A sign-in here replaces it in every cloud
							workspace.
						</Trans>
					) : (
						<Trans>
							Cloud workspaces use this account when they run {agentLabel}.
						</Trans>
					)}
				</Text>
				{signInForm()}
			</>
		);
	};

	return (
		// The scroll view must stay the sheet's only layout child (formSheet
		// cold-mount flex bug); title/toolbar render null into the native bar.
		<>
			<Stack.Screen options={{ title: agentLabel }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="gap-5 px-5 pb-10 pt-3"
				contentInsetAdjustmentBehavior="automatic"
				keyboardShouldPersistTaps="handled"
			>
				{body()}
			</ScrollView>
		</>
	);
}
