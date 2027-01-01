import { useLingui } from "@lingui/react/macro";
import { Stack, useRouter } from "expo-router";
import { PostHogMaskView } from "posthog-react-native";
import { useEffect } from "react";
import { ScrollView, TextInput } from "react-native";
import { HeaderToolbar } from "@/lib/navigation";
import { LINK_COLOR } from "@/lib/theme";
import { useSelectTextStore } from "../stores/selectTextStore";

/** The full text of one message, to copy a part of it. */
export function SelectTextSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const text = useSelectTextStore((state) => state.text);
	useEffect(() => () => useSelectTextStore.getState().close(), []);

	return (
		// The scroll view must stay the sheet's only layout child (formSheet
		// cold-mount flex bug); title/toolbar render null into the native bar.
		<>
			<Stack.Screen options={{ title: t({ message: "Select text" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="px-4 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
			>
				<PostHogMaskView>
					{/* iOS can only copy the whole of a selectable Text. */}
					<TextInput
						accessibilityLabel={t({ message: "Select text" })}
						className="text-foreground text-[17px] leading-[24px]"
						editable={false}
						multiline
						scrollEnabled={false}
						selectionColor={LINK_COLOR}
						textAlignVertical="top"
						value={text}
					/>
				</PostHogMaskView>
			</ScrollView>
		</>
	);
}
