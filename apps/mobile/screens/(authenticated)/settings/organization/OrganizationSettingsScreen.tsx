import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useReadableInset } from "@/hooks/useReadableInset";
import { useTheme } from "@/hooks/useTheme";
import { queryAnswer } from "@/lib/query";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";
import { OrganizationAvatar } from "@/screens/(authenticated)/components/OrganizationAvatar";
import { useOrganizations } from "@/screens/(authenticated)/hooks/useOrganizations";
import { useOrgMembersQuery } from "@/screens/(authenticated)/hooks/useOrgMembers";
import { UserAvatar } from "../components/UserAvatar";

export function OrganizationSettingsScreen() {
	const { t } = useLingui();
	const theme = useTheme();
	const router = useRouter();
	const {
		organizations,
		activeOrganization,
		activeOrganizationId,
		switchOrganization,
	} = useOrganizations();
	const membersQuery = useOrgMembersQuery();
	const membersAnswer = queryAnswer([membersQuery]);

	const memberRows = useMemo(
		() =>
			[...(membersQuery.data ?? [])].sort((a, b) =>
				a.user.name.localeCompare(b.user.name),
			),
		[membersQuery.data],
	);

	// 24pt (px-6) on a phone; a centered column on iPad.
	const readableInset = useReadableInset(24);
	return (
		<ScrollView
			className="bg-background flex-1"
			contentContainerClassName="pb-12"
			contentContainerStyle={{ paddingHorizontal: readableInset }}
		>
			<SafeAreaView edges={["left", "right"]}>
				<View className="items-center gap-2 py-8">
					<OrganizationAvatar
						name={activeOrganization?.name ?? "?"}
						logo={activeOrganization?.logo}
						size={64}
					/>
					<Text
						className="text-lg font-semibold"
						style={{ color: theme.foreground }}
					>
						{activeOrganization?.name}
					</Text>
					{activeOrganization?.slug ? (
						<Text className="text-sm" style={{ color: theme.mutedForeground }}>
							{activeOrganization.slug}
						</Text>
					) : null}
				</View>
				<Text
					className="mb-1 text-sm font-semibold"
					style={{ color: theme.mutedForeground }}
				>
					<Trans>Switch organization</Trans>
				</Text>
				{organizations.map((organization, index) => (
					<ListRow
						key={organization.id}
						icon={
							<OrganizationAvatar
								name={organization.name}
								logo={organization.logo}
								size={32}
							/>
						}
						label={organization.name}
						subtitle={organization.slug ?? undefined}
						trailing={
							organization.id === activeOrganizationId ? (
								<Ionicons
									name="checkmark-circle"
									size={18}
									color={theme.primary}
								/>
							) : null
						}
						onPress={() => {
							router.dismissAll();
							void switchOrganization(organization.id);
						}}
						isLast={index === organizations.length - 1}
					/>
				))}
				<Text
					className="mb-1 mt-8 text-sm font-semibold"
					style={{ color: theme.mutedForeground }}
				>
					<Trans>Members</Trans>
				</Text>
				{membersAnswer === "loading" ? (
					<View className="items-center py-6">
						<Spinner />
					</View>
				) : null}
				{membersAnswer === "failed" ? (
					<LoadFailedNotice
						message={t({ message: "Could not load members." })}
						onRetry={() => void membersQuery.refetch()}
					/>
				) : null}
				{memberRows.map((row, index) => (
					<ListRow
						key={row.id}
						icon={
							<UserAvatar
								name={row.user.name}
								image={row.user.image}
								className="size-8"
							/>
						}
						label={row.user.name}
						subtitle={row.user.email}
						trailing={
							<Text
								className="text-sm"
								style={{ color: theme.mutedForeground }}
							>
								{row.role[0].toUpperCase() + row.role.slice(1)}
							</Text>
						}
						isLast={index === memberRows.length - 1}
					/>
				))}
			</SafeAreaView>
		</ScrollView>
	);
}
