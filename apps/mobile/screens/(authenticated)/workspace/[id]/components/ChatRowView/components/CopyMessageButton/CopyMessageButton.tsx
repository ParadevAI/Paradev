import { useLingui } from "@lingui/react/macro";
import { Check, Copy } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Icon } from "@/components/ui/icon";
import { copyMessage } from "../../utils/copyMessage";

const COPIED_MS = 1500;

export function CopyMessageButton({ text }: { text: string }) {
	const { t } = useLingui();
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);

	return (
		<Pressable
			accessibilityLabel={
				copied ? t({ message: "Copied" }) : t({ message: "Copy message" })
			}
			accessibilityRole="button"
			className="web:hover:bg-white/10 size-8 items-center justify-center rounded-lg active:bg-white/10"
			onPress={() => {
				copyMessage(text);
				setCopied(true);
			}}
		>
			<Icon
				as={copied ? Check : Copy}
				className="text-muted-foreground size-5"
			/>
		</Pressable>
	);
}
