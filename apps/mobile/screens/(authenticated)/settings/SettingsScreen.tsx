import Ionicons from "@expo/vector-icons/Ionicons";
import { useLingui } from "@lingui/react/macro";
import type { ChatSendMode } from "@superset/db/schema";
import { formatDate } from "@superset/i18n/format";
import { BRAND } from "@superset/shared/brand";
import {
	ACCOUNT_DELETION_GRACE_DAYS,
	COMPANY,
} from "@superset/shared/constants";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Application from "expo-application";
import { useRouter } from "expo-router";
import { Alert, ScrollView, Switch, View } from "react-native";
import {
	SafeAreaView,
	useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { useDeleteAccount } from "@/hooks/useDeleteAccount";
import { useReadableInset } from "@/hooks/useReadableInset";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";
import { showActionSheet } from "@/lib/action-sheet";
import { useSession } from "@/lib/auth/client";
import { useGithubConnection } from "@/lib/github-connection";
import { openUrl } from "@/lib/open-url";
import { posthog } from "@/lib/posthog";
import { apiClient } from "@/lib/trpc/client";
import { useUpgrade } from "@/lib/upgrade";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { ListRowValue } from "@/screens/(authenticated)/components/ListRowValue";
import { OrganizationAvatar } from "@/screens/(authenticated)/components/OrganizationAvatar";
import {
	updateCachedUserSettings,
	useAcpChatEnabled,
} from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import { useChatSendMode } from "@/screens/(authenticated)/hooks/useChatSendMode";
import { useOrganizations } from "@/screens/(authenticated)/hooks/useOrganizations";
import { SettingsSection } from "./components/SettingsSection";
import { UserAvatar } from "./components/UserAvatar";
import { usePlanName } from "./hooks/usePlanName";

const WRITE_REVIEW_URL = `${COMPANY.APP_STORE_URL}?action=write-review`;

function ExternalIcon({ color }: { color: string }) {
	return <Ionicons name="open-outline" size={16} color={color} />;
}

function formatJoined(createdAt?: Date | string | null) {
	if (!createdAt) return null;
	const date = new Date(createdAt);
	if (Number.isNaN(date.getTime())) return null;
	return formatDate(date, { month: "long", year: "numeric" });
}

export function SettingsScreen() {
	const { t } = useLingui();
	const appName = BRAND.NAME;
	const router = useRouter();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const { data: session } = useSession();
	const queryClient = useQueryClient();
	const { activeOrganization } = useOrganizations();
	const { canManagePlan, openBillingSettings } = useUpgrade();
	const { signOut, isSigningOut } = useSignOut();
	const { deleteAccount, isDeleting } = useDeleteAccount();
	const github = useGithubConnection();
	const userId = session?.user.id;
	const savedAcpChatEnabled = useAcpChatEnabled();
	const updateChatSetting = useMutation({
		mutationFn: (enabled: boolean) =>
			apiClient.userSettings.update.mutate({ experimentalChat: enabled }),
		onSuccess: (settings, enabled) => {
			if (!updateCachedUserSettings(queryClient, userId, settings)) return;
			posthog.capture("chat_mode_toggled", {
				enabled,
				surface: "settings",
			});
		},
		onError: () =>
			Alert.alert(t({ message: "Couldn't update the Chat setting" })),
	});
	const acpChatEnabled = updateChatSetting.isPending
		? updateChatSetting.variables
		: savedAcpChatEnabled;

	const savedSendMode = useChatSendMode();
	const updateSendMode = useMutation({
		mutationFn: (chatSendMode: ChatSendMode) =>
			apiClient.userSettings.update.mutate({ chatSendMode }),
		onSuccess: (settings) =>
			updateCachedUserSettings(queryClient, userId, settings),
		onError: () =>
			Alert.alert(t({ message: "Couldn't update the follow-up setting" })),
	});
	const sendMode = updateSendMode.isPending
		? updateSendMode.variables
		: savedSendMode;
	const sendModeLabels: Record<ChatSendMode, string> = {
		steer: t({ message: "Steer" }),
		queue: t({ message: "Queue" }),
	};
	const chooseSendMode = () => {
		const modes: ChatSendMode[] = ["steer", "queue"];
		showActionSheet(
			{
				options: [
					...modes.map((mode) => sendModeLabels[mode]),
					t({ message: "Cancel" }),
				],
				cancelButtonIndex: modes.length,
			},
			(index) => {
				const mode = modes[index];
				if (mode && mode !== sendMode) updateSendMode.mutate(mode);
			},
		);
	};

	const user = session?.user;
	const plan = session?.session.plan;
	const planName = usePlanName();
	const planLabel = planName
		? planName[0].toUpperCase() + planName.slice(1)
		: "Free";
	const joined = formatJoined(user?.createdAt);

	const handleSignOut = () => {
		Alert.alert(t({ message: "Log out?" }), undefined, [
			{
				style: "cancel",
				text: t({ message: "Cancel" }),
			},
			{
				onPress: () => void signOut(),
				style: "destructive",
				text: t({ message: "Log out" }),
			},
		]);
	};

	const handleDeleteAccount = () => {
		Alert.alert(
			t({
				message: "Delete account?",
			}),
			t({
				message: `All of your data will be permanently deleted after ${ACCOUNT_DELETION_GRACE_DAYS} days. Sign back in before then to restore your account.`,
			}),
			[
				{
					style: "cancel",
					text: t({ message: "Cancel" }),
				},
				{
					style: "destructive",
					text: t({
						message: "Delete account",
					}),
					onPress: () => {
						deleteAccount().catch(() => {
							Alert.alert(
								t({
									message: "Could not delete account",
								}),
								t({
									message:
										"Something went wrong. Try again, or contact support@paradev.com.",
								}),
							);
						});
					},
				},
			],
		);
	};

	const handleGithub = () => {
		if (github.connection) {
			Alert.alert(
				t({ message: "Disconnect GitHub?" }),
				t({
					message:
						"Pull requests, comments and pushes from Paradev will no longer be made as you.",
				}),
				[
					{ style: "cancel", text: t({ message: "Cancel" }) },
					{
						style: "destructive",
						text: t({ message: "Disconnect" }),
						onPress: () => github.disconnect.mutate(),
					},
				],
			);
			return;
		}
		github.connect.mutate();
	};

	// 24pt (px-6) on a phone; a centered column on iPad.
	const readableInset = useReadableInset(24);
	return (
		<ScrollView
			className="bg-background flex-1"
			contentContainerStyle={{
				paddingBottom: insets.bottom,
				paddingHorizontal: readableInset,
			}}
		>
			<SafeAreaView edges={["left", "right"]}>
				<View className="items-center pt-4">
					<UserAvatar
						name={user?.name ?? "?"}
						image={user?.image}
						className="size-20"
						textClassName="text-xl"
					/>
				</View>
				<View className="gap-1 pt-5">
					<Text
						className="text-2xl font-semibold"
						style={{ color: theme.foreground }}
					>
						{user?.name}
					</Text>
					<Text className="text-base" style={{ color: theme.mutedForeground }}>
						{user?.email}
					</Text>
					<Text className="text-sm" style={{ color: theme.mutedForeground }}>
						{joined
							? t({
									message: `${planLabel} · Joined ${joined}`,
								})
							: planLabel}
					</Text>
				</View>

				<SettingsSection
					label={t({
						message: "Organization",
					})}
				>
					<ListRow
						icon={
							<Ionicons
								name="people-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({
							message: "Organization",
						})}
						trailing={
							<ListRowValue
								value={activeOrganization?.name ?? ""}
								accessory={
									activeOrganization ? (
										<OrganizationAvatar
											name={activeOrganization.name}
											logo={activeOrganization.logo}
											size={20}
										/>
									) : undefined
								}
							/>
						}
						onPress={() =>
							router.push("/(authenticated)/settings/organization")
						}
					/>
					{plan ? (
						<ListRow
							icon={
								<Ionicons
									name="document-text-outline"
									size={20}
									color={theme.mutedForeground}
								/>
							}
							label={t({ message: "Pages" })}
							trailing={
								<Ionicons
									name="chevron-forward"
									size={18}
									color={theme.mutedForeground}
								/>
							}
							onPress={() => router.push("/(authenticated)/pages")}
						/>
					) : null}
					{plan ? (
						<ListRow
							icon={
								<Ionicons
									name="cube-outline"
									size={20}
									color={theme.mutedForeground}
								/>
							}
							label={t({ message: "Environments" })}
							trailing={
								<Ionicons
									name="chevron-forward"
									size={18}
									color={theme.mutedForeground}
								/>
							}
							onPress={() =>
								router.push("/(authenticated)/settings/environments")
							}
						/>
					) : null}
					<ListRow
						icon={
							<Ionicons
								name="desktop-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({ message: "Hosts" })}
						trailing={
							<Ionicons
								name="chevron-forward"
								size={18}
								color={theme.mutedForeground}
							/>
						}
						onPress={() => router.push("/(authenticated)/settings/hosts")}
						isLast
					/>
				</SettingsSection>

				{github.available !== false ? (
					<SettingsSection label={t({ message: "Connections" })}>
						<ListRow
							icon={
								<Ionicons
									name="logo-github"
									size={20}
									color={theme.mutedForeground}
								/>
							}
							label={t({ message: "GitHub" })}
							subtitle={
								github.connection
									? t({
											message:
												"Pull requests, comments and pushes from Paradev are made as you.",
										})
									: t({
											message:
												"Connect to act on pull requests as yourself instead of as the workspace.",
										})
							}
							trailing={
								<ListRowValue
									value={
										github.isLoading
											? ""
											: github.isError
												? t({ message: "Couldn't check" })
												: (github.connection?.login ??
													t({ message: "Not connected" }))
									}
								/>
							}
							onPress={
								github.isLoading || github.isError ? undefined : handleGithub
							}
							isLast
						/>
					</SettingsSection>
				) : null}

				<SettingsSection label={t({ message: "Plan", context: "billing" })}>
					<ListRow
						icon={
							<Ionicons
								name="card-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={
							canManagePlan
								? t({ message: "Manage Plan" })
								: t({ message: "Plan", context: "billing" })
						}
						trailing={
							<ListRowValue value={planLabel} chevron={canManagePlan} />
						}
						onPress={canManagePlan ? openBillingSettings : undefined}
						isLast
					/>
				</SettingsSection>

				<SettingsSection label={t({ message: "Agents" })}>
					<ListRow
						icon={
							<Ionicons
								name="key-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({ message: "Agent accounts" })}
						subtitle={t({ message: "The accounts your cloud workspaces use" })}
						subtitleLines={2}
						trailing={
							<Ionicons
								name="chevron-forward"
								size={18}
								color={theme.mutedForeground}
							/>
						}
						onPress={() => router.push("/(authenticated)/settings/agents")}
					/>
					<ListRow
						icon={
							<Ionicons
								name="chatbubbles-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({ message: "Chat interface" })}
						subtitle={t({
							message:
								"Open Claude Code, Codex, OpenCode, and Pi sessions as chats",
						})}
						subtitleLines={3}
						trailing={
							<Switch
								value={acpChatEnabled}
								disabled={updateChatSetting.isPending}
								onValueChange={(enabled) => updateChatSetting.mutate(enabled)}
								accessibilityLabel={t({ message: "Chat interface" })}
							/>
						}
					/>
					<ListRow
						icon={
							<Ionicons
								name="return-down-forward-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({ message: "Follow-up messages" })}
						subtitle={t({
							message:
								"Steer sends a follow-up into the turn in progress. Queue holds it until the turn ends.",
						})}
						subtitleLines={6}
						trailing={<ListRowValue value={sendModeLabels[sendMode]} />}
						onPress={chooseSendMode}
						isLast
					/>
				</SettingsSection>

				<SettingsSection label={t({ message: "Support" })}>
					<ListRow
						icon={
							<Ionicons
								name="help-circle-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({
							message: "Help & Docs",
						})}
						trailing={<ExternalIcon color={theme.mutedForeground} />}
						onPress={() => openUrl(COMPANY.DOCS_URL)}
					/>
					<ListRow
						icon={
							<Ionicons
								name="logo-discord"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({
							message: "Community",
						})}
						trailing={<ExternalIcon color={theme.mutedForeground} />}
						onPress={() => openUrl(COMPANY.DISCORD_URL)}
					/>
					<ListRow
						icon={
							<Ionicons
								name="mail-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({
							message: "Contact Support",
						})}
						trailing={<ExternalIcon color={theme.mutedForeground} />}
						onPress={() => openUrl(COMPANY.MAIL_TO)}
					/>
					<ListRow
						icon={
							<Ionicons
								name="star-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({
							message: `Rate ${appName}`,
						})}
						trailing={<ExternalIcon color={theme.mutedForeground} />}
						onPress={() => openUrl(WRITE_REVIEW_URL)}
						isLast
					/>
				</SettingsSection>

				<SettingsSection label={t({ message: "More" })}>
					<ListRow
						icon={
							<Ionicons
								name="log-out-outline"
								size={20}
								color={theme.mutedForeground}
							/>
						}
						label={t({ message: "Sign out" })}
						onPress={isSigningOut ? undefined : handleSignOut}
						isLast
					/>
				</SettingsSection>

				<SettingsSection
					label={t({
						message: "Danger Zone",
					})}
				>
					<ListRow
						icon={
							<Ionicons
								name="trash-outline"
								size={20}
								color={theme.destructive}
							/>
						}
						label={t({
							message: "Delete Account",
						})}
						destructive
						onPress={isDeleting ? undefined : handleDeleteAccount}
						isLast
					/>
				</SettingsSection>

				<Text
					className="pt-10 text-center text-xs uppercase"
					style={{ color: theme.mutedForeground }}
				>
					{`${BRAND.NAME} v${Application.nativeApplicationVersion ?? "0.0.0"} (${Application.nativeBuildVersion ?? "0"})`}
				</Text>
			</SafeAreaView>
		</ScrollView>
	);
}
