import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useCloudEnvironments } from "@/hooks/useCloudEnvironments";
import { useReadableInset } from "@/hooks/useReadableInset";
import { useTheme } from "@/hooks/useTheme";
import { billingRefusal } from "@/lib/errors";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";

export function EnvironmentsSettingsScreen() {
	const { t } = useLingui();
	const theme = useTheme();
	const router = useRouter();
	const environmentsQuery = useCloudEnvironments();
	const environments = environmentsQuery.data;
	const refusal = billingRefusal(environmentsQuery.error);
	const readableInset = useReadableInset(24);

	const openCreate = () =>
		router.push("/(authenticated)/settings/environments/new");

	return (
		<ScrollView
			className="bg-background flex-1"
			contentContainerClassName="pb-12"
			contentContainerStyle={{ paddingHorizontal: readableInset }}
		>
			<SafeAreaView edges={["left", "right"]}>
				{environments ? (
					<>
						<Text
							className="pb-2 pt-4 text-sm leading-5"
							style={{ color: theme.mutedForeground }}
						>
							<Trans>
								An environment holds your repositories, variables, and region.
								Start as many workspaces from it as you need.
							</Trans>
						</Text>
						{environments.map((environment) => (
							<ListRow
								key={environment.id}
								icon={
									<Ionicons
										name="cube-outline"
										size={20}
										color={theme.mutedForeground}
									/>
								}
								label={environment.name}
								subtitle={environment.repositories
									.map((repository) => repository.fullName)
									.join(", ")}
							/>
						))}
						<ListRow
							icon={<Ionicons name="add" size={20} color={theme.foreground} />}
							label={t({ message: "New environment" })}
							onPress={openCreate}
							isLast
						/>
					</>
				) : refusal ? (
					<Text
						className="py-16 text-center text-sm leading-5"
						style={{ color: theme.mutedForeground }}
					>
						{refusal.message}
					</Text>
				) : environmentsQuery.isError ? (
					<LoadFailedNotice
						message={t({ message: "Could not load environments" })}
						onRetry={() => void environmentsQuery.refetch()}
					/>
				) : (
					<View className="items-center py-16">
						<Spinner />
					</View>
				)}
			</SafeAreaView>
		</ScrollView>
	);
}
