import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Container, Plus } from "lucide-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { billingRefusal } from "@/lib/errors";
import { HeaderToolbar } from "@/lib/navigation";
import { posthog } from "@/lib/posthog";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useCloudCreateSelection } from "@/screens/(authenticated)/(home)/hooks/useCloudCreateSelection";

/**
 * Picks which environment the next cloud workspace is created in — the image
 * or captured fork its sandbox starts from.
 */
export function EnvironmentPickerScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const params = useLocalSearchParams<{ projectId?: string }>();
	const projectId = params.projectId || null;
	const setEnvironment = useNewSessionPreferencesStore(
		(state) => state.setEnvironment,
	);

	const { environmentsQuery, linked, other, environment } =
		useCloudCreateSelection(projectId);
	const environments = [...linked, ...other];
	const selectedId = environment?.id ?? null;

	let notice: string | null = null;
	let retry: (() => void) | null = null;
	if (environments.length === 0) {
		if (environmentsQuery.isError) {
			const refusal = billingRefusal(environmentsQuery.error);
			notice =
				refusal?.message ?? t({ message: "Could not load environments" });
			if (!refusal) retry = () => void environmentsQuery.refetch();
		} else if (!environmentsQuery.isPending) {
			notice = t({ message: "No environments yet." });
		}
	}

	const renderRow = (row: (typeof environments)[number]) => (
		<Pressable
			key={row.id}
			onPress={() => {
				setEnvironment(projectId, row.id);
				posthog.capture("new_session_environment_selected", {
					environment_id: row.id,
				});
				router.back();
			}}
			className="flex-row items-center gap-2.5 py-2.5"
			ph-label="new-session-environment-row"
		>
			<Container size={18} color={theme.mutedForeground} />
			<Text
				className="flex-1 text-sm font-medium"
				numberOfLines={1}
				style={{ color: theme.foreground }}
			>
				{row.name}
			</Text>
			{row.id === selectedId ? (
				<Ionicons name="checkmark-circle" size={18} color={theme.primary} />
			) : null}
		</Pressable>
	);

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentContainerStyle={{
				flexGrow: 1,
				paddingTop: 8,
				paddingBottom: insets.bottom + 8,
			}}
		>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({ message: "Close" })}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			{environmentsQuery.isPending ? (
				<View className="items-center py-8">
					<Spinner />
				</View>
			) : null}
			{notice ? (
				<View className="items-center gap-3 py-6">
					<Text
						className="text-center text-sm"
						style={{ color: theme.mutedForeground }}
					>
						{notice}
					</Text>
					{retry ? (
						<Button size="sm" variant="secondary" onPress={retry}>
							<Text>
								<Trans>Try again</Trans>
							</Text>
						</Button>
					) : null}
				</View>
			) : null}
			{notice === null ? (
				<>
					{linked.map(renderRow)}
					{projectId !== null && other.length > 0 ? (
						<Text
							className="pb-1 pt-3 text-sm font-semibold"
							style={{ color: theme.mutedForeground }}
						>
							<Trans>Other environments</Trans>
						</Text>
					) : null}
					{other.map(renderRow)}
				</>
			) : null}
			{environmentsQuery.data ? (
				<Pressable
					accessibilityRole="button"
					onPress={() =>
						router.replace({
							pathname: "/(authenticated)/settings/environments/new",
							params: { forNewSession: "1" },
						})
					}
					className="flex-row items-center gap-2.5 py-2.5"
					ph-label="new-session-new-environment"
				>
					<Plus size={18} color={theme.mutedForeground} />
					<Text
						className="flex-1 text-sm font-medium"
						style={{ color: theme.foreground }}
					>
						<Trans>New environment</Trans>
					</Text>
				</Pressable>
			) : null}
		</ScrollView>
	);
}
