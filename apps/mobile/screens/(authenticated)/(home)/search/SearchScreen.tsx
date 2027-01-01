import { Plural, useLingui } from "@lingui/react/macro";
import {
	type NativeStackNavigationProp,
	useNavigation,
	useRouter,
} from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { HeaderToolbar, WORKSPACE_ROUTE_NAME } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { SECTION_LABEL } from "@/screens/(authenticated)/(home)/home/components/SectionLabel";
import { useScopeSelection } from "@/screens/(authenticated)/(home)/hooks/useScopeSelection";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";
import { useScopedWorkspaces } from "@/screens/(authenticated)/hooks/useScopedWorkspaces";
import { SearchBar, type SearchBarHandle } from "./components/SearchBar";
import { SearchResultRow } from "./components/SearchResultRow";
import { filterWorkspaces } from "./utils/workspaceSearch";

/**
 * The native search bar lives in this sheet, not on the home screen: on a
 * root screen, activating a UISearchController on iOS 26 lays an invisible
 * view over the content that swallows every touch (#6659, unfixed through
 * react-native-screens 4.27 / iOS 26.5). On a formSheet's own header the same bar activates
 * properly — results tap, search dismisses (verified iOS 26.0). A nested
 * Stack inside the sheet never activates the controller, so no cancel ✕.
 *
 * The pool mirrors the home list's scope: every place under All hosts, the
 * selected machine's workspaces, or Cloud's sandboxes — machines outside the
 * scope aren't in memory to search. The count row says which pool answered.
 */

export function SearchScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const navigation =
		useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
	const searchBarRef = useRef<SearchBarHandle>(null);
	const [query, setQuery] = useState("");
	const clearQuery = useCallback(() => setQuery(""), []);
	const { scope, everything } = useScopeSelection();
	const cloudScope = scope === "cloud";
	const multiScope = scope === "multi";
	const {
		workspaces: sorted,
		detailOf,
		projectNamesById,
		terminalsByWorkspace,
		answer,
		retry,
	} = useScopedWorkspaces();

	const results = useMemo(
		() =>
			filterWorkspaces(sorted, query, projectNamesById, terminalsByWorkspace),
		[sorted, query, projectNamesById, terminalsByWorkspace],
	);

	const searching = query.trim().length > 0;
	const showCount = searching && (results.length > 0 || answer === "answered");

	// `autoFocus` is Android-only in react-native-screens. Focusing at mount
	// lands on a bar the sheet has not installed in its header yet, so wait
	// for the presentation to finish.
	useEffect(
		() =>
			navigation.addListener("transitionEnd", (event) => {
				if (!event.data.closing) searchBarRef.current?.focus();
			}),
		[navigation],
	);

	const open = useCallback(
		(workspace: HostWorkspaceItem) => {
			// A push alone would land behind this sheet — the modal sits above
			// the whole stack — so close first; the routing queue keeps order.
			router.back();
			const { routes, index } = navigation.getState();
			if (routes[index - 1]?.name === WORKSPACE_ROUTE_NAME) {
				router.replace(`/(authenticated)/workspace/${workspace.id}`);
			} else {
				router.push(`/(authenticated)/workspace/${workspace.id}`);
			}
		},
		[router, navigation],
	);
	const close = useCallback(() => router.back(), [router]);
	const openFirst = useCallback(() => {
		const first = results.find((workspace) => !detailOf(workspace).unreachable);
		if (first) open(first);
	}, [results, open, detailOf]);

	return (
		<>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({
						message: "Close",
					})}
					onPress={close}
				/>
			</HeaderToolbar>
			<SearchBar
				ref={searchBarRef}
				placeholder={t({
					message: "Search workspaces",
				})}
				onChangeText={setQuery}
				onCancel={clearQuery}
				onSubmit={openFirst}
				onClose={close}
			/>
			<FlatList
				className="bg-background"
				contentInsetAdjustmentBehavior="automatic"
				contentContainerClassName="pb-8"
				data={results}
				keyExtractor={(workspace) => workspace.id}
				keyboardDismissMode="on-drag"
				keyboardShouldPersistTaps="handled"
				ListHeaderComponent={
					showCount ? (
						<Text className={cn(SECTION_LABEL.label, "px-4 pb-1 pt-2")}>
							{cloudScope ? (
								<Plural
									value={results.length}
									one="# result in Cloud"
									other="# results in Cloud"
								/>
							) : multiScope && everything ? (
								<Plural
									value={results.length}
									one="# result across all hosts"
									other="# results across all hosts"
								/>
							) : multiScope ? (
								<Plural
									value={results.length}
									one="# result across the selected places"
									other="# results across the selected places"
								/>
							) : (
								<Plural
									value={results.length}
									one="# result on this host"
									other="# results on this host"
								/>
							)}
						</Text>
					) : undefined
				}
				renderItem={({ item: workspace }) => {
					const detail = detailOf(workspace);
					return (
						<SearchResultRow
							workspace={workspace}
							placeName={detail.placeName}
							projectName={detail.projectName}
							attention={detail.attention}
							creating={detail.creating}
							unreachable={detail.unreachable}
							onOpen={() => open(workspace)}
						/>
					);
				}}
				ListEmptyComponent={
					answer === "loading" ? (
						<View className="items-center py-16">
							<Spinner />
						</View>
					) : answer === "failed" ? (
						<View className="py-10">
							<LoadFailedNotice
								message={t({ message: "Could not load workspaces" })}
								onRetry={retry}
							/>
						</View>
					) : (
						<View className="items-center py-16">
							<Text className="text-muted-foreground text-[14px]">
								{searching
									? t({
											message: "No workspaces match your search",
										})
									: cloudScope
										? t({
												message: "No cloud workspaces yet",
											})
										: multiScope
											? t({ message: "No workspaces yet" })
											: t({
													message: "No workspaces on this host yet",
												})}
							</Text>
						</View>
					)
				}
			/>
		</>
	);
}
