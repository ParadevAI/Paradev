import Ionicons from "@expo/vector-icons/Ionicons";
import { useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { HeaderToolbar } from "@/lib/navigation";
import { posthog } from "@/lib/posthog";
import { cn } from "@/lib/utils";
import {
	type NewChatPlace,
	useNewChatTargets,
} from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/hooks/useNewChatTargets";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { CloudIcon } from "@/screens/(authenticated)/components/CloudIcon";
import { HostStatusDot } from "@/screens/(authenticated)/components/HostStatusDot";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";

export function PlacePickerScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const params = useLocalSearchParams<{ placeId?: string }>();
	const {
		places,
		place: selected,
		placesAnswer,
		retryPlaces,
	} = useNewChatTargets([], params.placeId || null);
	const setPlaceId = useNewSessionPreferencesStore((state) => state.setPlaceId);

	const select = (place: NewChatPlace) => {
		setPlaceId(place.id);
		posthog.capture("new_session_place_selected", { place_kind: place.kind });
		router.back();
	};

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
			{places.map((place) => (
				<Pressable
					key={place.id}
					onPress={() => select(place)}
					disabled={!place.isOnline}
					accessibilityState={{
						selected: place.id === selected?.id,
						disabled: !place.isOnline,
					}}
					className={cn(
						"flex-row items-center gap-2.5 py-2.5",
						!place.isOnline && "opacity-50",
					)}
					ph-label="new-session-place-row"
				>
					<View className="size-8 items-center justify-center">
						{place.kind === "cloud" ? (
							<Icon as={CloudIcon} className="text-muted-foreground size-5" />
						) : (
							<HostStatusDot isOnline={place.isOnline} />
						)}
					</View>
					<Text
						className="flex-1 text-sm font-medium"
						numberOfLines={1}
						style={{ color: theme.foreground }}
					>
						{place.name}
					</Text>
					{place.id === selected?.id ? (
						<Ionicons name="checkmark-circle" size={18} color={theme.primary} />
					) : null}
				</Pressable>
			))}
			{placesAnswer === "loading" ? (
				<View className="items-center py-6">
					<Spinner />
				</View>
			) : null}
			{placesAnswer === "failed" ? (
				<LoadFailedNotice
					message={t({ message: "Could not load your machines" })}
					onRetry={retryPlaces}
				/>
			) : null}
		</ScrollView>
	);
}
