import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useMemo } from "react";
import { ScrollView, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { useHostsPresence } from "@/hooks/useHostsPresence";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { posthog } from "@/lib/posthog";
import { queryAnswer } from "@/lib/query";
import { SheetRow } from "@/screens/(authenticated)/(home)/filter/components/SheetRow";
import { useWorkspacesFilterStore } from "@/screens/(authenticated)/(home)/home/stores/workspacesFilterStore";
import { useScopeSelection } from "@/screens/(authenticated)/(home)/hooks/useScopeSelection";
import {
	canTickHost,
	everythingSelection,
	MAX_SELECTED_HOSTS,
	type ScopeSelection,
	toggleCloud,
	toggleHost,
} from "@/screens/(authenticated)/(home)/utils/scopeSelection";
import { CloudIcon } from "@/screens/(authenticated)/components/CloudIcon";
import { HostStatusDot } from "@/screens/(authenticated)/components/HostStatusDot";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";

/**
 * Which places the list shows: Cloud and up to three machines, each ticked
 * on its own; at least one stays ticked. The sheet stays open while you
 * tick.
 */
export function ScopeFilterScreen() {
	const { t } = useLingui();
	const { hosts, query: hostsQuery } = useOrgHosts();
	const hostsAnswer = queryAnswer([hostsQuery]);
	const { selection, allOffered, everything } = useScopeSelection();
	const setSelection = useWorkspacesFilterStore((store) => store.setSelection);

	const { presence } = useHostsPresence(hosts);

	const sortedHosts = useMemo(
		() =>
			hosts
				.map((host) => ({
					...host,
					isOnline: presence?.get(host.machineId)?.online ?? host.isOnline,
				}))
				.sort((a, b) => a.name.localeCompare(b.name)),
		[hosts, presence],
	);

	const apply = (next: ScopeSelection, filter: "all" | "cloud" | "machine") => {
		if (next === selection) return;
		setSelection(next);
		posthog.capture("filter_applied", { filter: "host", value: filter });
	};

	return (
		<ScrollView
			className="bg-background flex-1"
			contentContainerClassName="pb-10"
		>
			{allOffered ? (
				<SheetRow
					label={t({ message: "All hosts" })}
					checked={everything}
					onPress={() => apply(everythingSelection(sortedHosts), "all")}
				/>
			) : null}
			<SheetRow
				icon={
					<Icon
						as={CloudIcon}
						className="text-muted-foreground size-4"
						strokeWidth={2}
					/>
				}
				label={t({ message: "Cloud" })}
				checked={selection.cloud}
				onPress={() => apply(toggleCloud(selection), "cloud")}
				isLast={sortedHosts.length === 0}
			/>
			{sortedHosts.map((host, index) => {
				const ticked = selection.hosts.includes(host.machineId);
				const tickable = canTickHost(selection, host.machineId);
				return (
					<View
						key={host.machineId}
						className={tickable ? undefined : "opacity-50"}
					>
						<SheetRow
							icon={<HostStatusDot isOnline={host.isOnline} />}
							label={host.name}
							subtitle={
								tickable
									? undefined
									: t({
											message: plural(MAX_SELECTED_HOSTS, {
												one: "Up to # host at a time",
												other: "Up to # hosts at a time",
											}),
										})
							}
							checked={ticked}
							onPress={
								tickable
									? () =>
											apply(toggleHost(selection, host.machineId), "machine")
									: undefined
							}
							isLast={index === sortedHosts.length - 1}
						/>
					</View>
				);
			})}
			{hostsAnswer === "loading" ? (
				<View className="items-center py-6">
					<Spinner />
				</View>
			) : null}
			{hostsAnswer === "failed" ? (
				<LoadFailedNotice
					message={t({ message: "Could not load your machines" })}
					onRetry={() => void hostsQuery.refetch()}
				/>
			) : null}
		</ScrollView>
	);
}
