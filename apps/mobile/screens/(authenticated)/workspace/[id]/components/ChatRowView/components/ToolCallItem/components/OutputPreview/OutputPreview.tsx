import { Trans } from "@lingui/react/macro";
import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { type PreviewFrom, previewText } from "../../utils/previewText";

export function OutputPreview({
	text,
	from = "start",
	children,
}: {
	text: string;
	/** The end to keep in view; the button to see more sits at the other one. */
	from?: PreviewFrom;
	children: (visible: string) => ReactNode;
}) {
	const [step, setStep] = useState(0);
	const visible = previewText(text, from, step);
	const clipped = visible.length < text.length;
	const toggle =
		clipped || step > 0 ? (
			<Pressable
				accessibilityRole="button"
				className="self-start py-1 active:opacity-60"
				hitSlop={8}
				onPress={() => setStep(clipped ? step + 1 : 0)}
			>
				<Text className="text-muted-foreground text-xs underline">
					{clipped ? <Trans>Show more</Trans> : <Trans>Show less</Trans>}
				</Text>
			</Pressable>
		) : null;
	return (
		<View>
			{from === "end" ? toggle : null}
			{children(visible)}
			{from === "start" ? toggle : null}
		</View>
	);
}
