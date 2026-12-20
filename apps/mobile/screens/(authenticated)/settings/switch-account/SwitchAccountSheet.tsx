import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/text";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";
import { useSession } from "@/lib/auth/client";
import { HeaderToolbar } from "@/lib/navigation";
import { apiClient } from "@/lib/trpc/client";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { OrganizationAvatar } from "@/screens/(authenticated)/components/OrganizationAvatar";
import { useOrganizations } from "@/screens/(authenticated)/hooks/useOrganizations";

export function SwitchAccountSheet() {
	const { t } = useLingui();
	const theme = useTheme();
	const router = useRouter();
	const { data: session } = useSession();
	const {
		organizations,
		activeOrganizationId,
		isLoadingOrganizations,
		organizationsFailed,
		switchOrganization,
	} = useOrganizations();
	const { signOut } = useSignOut();
	const signOutOnDismiss = useRef<typeof signOut | null>(null);
	useEffect(() => {
		return () => {
			void signOutOnDismiss.current?.();
		};
	}, []);

	const { data: planNames } = useQuery({
		queryKey: ["cloud", "user", "myOrganizationPlans", session?.user.id],
		enabled: !!session,
		queryFn: () =>
			apiClient.user.myOrganizationPlans.query(undefined, {
				context: { skipBatch: true },
			}),
		staleTime: 30_000,
	});
	const planLabels = new Map([
		["Free", t({ message: "Free" })],
		["Pro", t({ message: "Pro" })],
		["Team", t({ message: "Team" })],
		["Enterprise", t({ message: "Enterprise" })],
	]);

	const orderedOrganizations = [...organizations].sort(
		(a, b) =>
			Number(b.id === activeOrganizationId) -
			Number(a.id === activeOrganizationId),
	);

	const chooseOrganization = (organizationId: string) => {
		if (organizationId === activeOrganizationId) {
			router.back();
			return;
		}
		router.dismissAll();
		void switchOrganization(organizationId).then((switched) => {
			if (switched) return;
			Alert.alert(
				t({ message: "Couldn't switch organization" }),
				t({ message: "Check your connection and try again" }),
			);
		});
	};

	const confirmAccountSwitch = () => {
		Alert.alert(
			t({ message: "Switch account?" }),
			session?.user.email
				? t({
						message: `You’ll be logged out of ${session.user.email} so you can sign in with another account.`,
					})
				: t({ message: "Log out?" }),
			[
				{ style: "cancel", text: t({ message: "Cancel" }) },
				{
					style: "destructive",
					text: t({ message: "Log out" }),
					onPress: () => {
						signOutOnDismiss.current = signOut;
						router.back();
					},
				},
			],
		);
	};

	return (
		<>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="px-6 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
			>
				<Text
					className="mb-1 text-sm font-semibold"
					style={{ color: theme.mutedForeground }}
				>
					<Trans>Organizations</Trans>
				</Text>
				{isLoadingOrganizations ? (
					<View className="items-center py-6">
						<ActivityIndicator color={theme.mutedForeground} />
					</View>
				) : organizationsFailed && !organizations.length ? (
					<Text
						className="py-4 text-sm"
						style={{ color: theme.mutedForeground }}
					>
						<Trans>Couldn't load your organizations.</Trans>
					</Text>
				) : (
					orderedOrganizations.map((organization) => {
						const isActive = organization.id === activeOrganizationId;
						const planName = planNames?.[organization.id];
						return (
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
									<View className="flex-row items-center gap-2">
										{planName ? (
											<Badge variant="secondary">
												<Text>{planLabels.get(planName) ?? planName}</Text>
											</Badge>
										) : null}
										{isActive ? (
											<Ionicons
												name="checkmark-circle"
												size={18}
												color={theme.primary}
												accessibilityLabel={t({
													message: "Current organization",
												})}
											/>
										) : null}
									</View>
								}
								onPress={() => chooseOrganization(organization.id)}
							/>
						);
					})
				)}
				<ListRow
					icon={
						<Ionicons
							name="log-in-outline"
							size={20}
							color={theme.mutedForeground}
						/>
					}
					label={t({ message: "Sign in with another account" })}
					subtitle={session?.user.email}
					subtitleLines={2}
					onPress={confirmAccountSwitch}
					isLast
				/>
			</ScrollView>
		</>
	);
}
