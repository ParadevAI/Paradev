import { useLingui } from "@lingui/react/macro";
import { Stack, useNavigation, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, TextInput, type TextInputInstance } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { HeaderToolbar } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { PressableScale } from "@/screens/(authenticated)/components/PressableScale";
import { useSheetAutoFocus } from "../hooks/useSheetAutoFocus";
import { useMessageEditStore } from "../stores/messageEditStore";

export function EditMessageSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const navigation = useNavigation();
	const theme = useTheme();
	const edit = useMessageEditStore((state) => state.edit);
	useEffect(() => () => useMessageEditStore.getState().close(), []);

	const inputRef = useRef<TextInputInstance>(null);
	const autoFocus = useSheetAutoFocus(inputRef);
	const [text, setText] = useState(edit?.text ?? "");
	const [sending, setSending] = useState(false);
	const canSend = edit !== null && text.trim().length > 0 && !sending;

	const send = async () => {
		if (!canSend) return;
		setSending(true);
		const sent = await edit.send(text);
		setSending(false);
		if (sent && navigation.isFocused()) router.back();
	};

	return (
		// The scroll view must stay the sheet's only layout child (formSheet
		// cold-mount flex bug); title/toolbar render null into the native bar.
		<>
			<Stack.Screen options={{ title: t({ message: "Edit message" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="gap-3 px-3 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
				keyboardDismissMode="on-drag"
				keyboardShouldPersistTaps="handled"
			>
				<TextInput
					ref={inputRef}
					accessibilityLabel={t({ message: "Edit message" })}
					autoFocus={autoFocus}
					className="border-border text-foreground max-h-48 min-h-32 rounded-xl border px-3.5 py-3 text-[17px]"
					editable={!sending}
					multiline
					onChangeText={setText}
					selectionColor={theme.foreground}
					textAlignVertical="top"
					value={text}
				/>
				<Text className="text-muted-foreground text-[13px]">
					{t({ message: "Later messages are removed." })}
				</Text>
				<PressableScale
					accessibilityRole="button"
					accessibilityState={{ disabled: !canSend, busy: sending }}
					className={cn(
						"items-center rounded-xl py-3",
						canSend ? "bg-primary" : "bg-primary/40",
					)}
					disabled={!canSend}
					onPress={() => void send()}
				>
					<Text className="text-primary-foreground font-semibold text-[15px]">
						{sending ? t({ message: "Sending…" }) : t({ message: "Send" })}
					</Text>
				</PressableScale>
			</ScrollView>
		</>
	);
}
