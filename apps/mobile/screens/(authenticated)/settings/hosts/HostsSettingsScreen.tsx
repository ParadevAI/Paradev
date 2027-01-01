import { Trans } from "@lingui/react/macro";
import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { useReadableInset } from "@/hooks/useReadableInset";
import { useTheme } from "@/hooks/useTheme";
import { openUrl } from "@/lib/open-url";
import { useRefreshHostsPresence } from "@/screens/(authenticated)/(home)/home/hooks/useRefreshHostsPresence";
import { HostRow } from "./components/HostRow";

export function HostsSettingsScreen() {
	const appName = BRAND.NAME;
	const theme = useTheme();
	const { hosts, query: hostsQuery, presenceStatus } = useOrgHosts();
	const refreshPresence = useRefreshHostsPresence();
	const [checking, setChecking] = useState(false);

	const hostRows = useMemo(
		() => [...hosts].sort((a, b) => a.name.localeCompare(b.name)),
		[hosts],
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
				{hostsQuery.isSuccess && hostRows.length === 0 ? (
					// Same dead end as the home screen's: a device only reaches the
					// relay once someone opts it in on a desktop, so an empty list here
					// is a setup step nobody has been told about. Only once the query
					// has answered — an empty list while it is pending is not an answer.
					<View className="items-center gap-4 py-16">
						<Text className="text-base font-medium text-foreground">
							<Trans>No devices yet</Trans>
						</Text>
						<Text
							className="text-center text-sm leading-5"
							style={{ color: theme.mutedForeground }}
						>
							<Trans>
								In the {appName} desktop app, open Settings → Remote Access and
								turn on “Allow remote access to this device via relay”.
							</Trans>
						</Text>
						<Button
							variant="secondary"
							onPress={() => openUrl(`${COMPANY.DOCS_URL}/remote-access`)}
						>
							<Text>
								<Trans>Read the setup guide</Trans>
							</Text>
						</Button>
					</View>
				) : null}
				{hostRows.map((host, index) => (
					<HostRow
						key={host.machineId}
						name={host.name}
						isOnline={host.isOnline}
						presenceStatus={presenceStatus}
						isLast={index === hostRows.length - 1}
					/>
				))}
				{presenceStatus === "unavailable" ? (
					<Button
						className="mt-6 self-center"
						size="sm"
						variant="secondary"
						disabled={checking}
						onPress={() => {
							setChecking(true);
							void refreshPresence().finally(() => setChecking(false));
						}}
					>
						<Text>
							{checking ? <Trans>Checking…</Trans> : <Trans>Try again</Trans>}
						</Text>
					</Button>
				) : null}
			</SafeAreaView>
		</ScrollView>
	);
}
