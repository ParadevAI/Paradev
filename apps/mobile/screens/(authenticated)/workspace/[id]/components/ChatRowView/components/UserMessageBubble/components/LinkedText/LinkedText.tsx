import * as Haptics from "expo-haptics";
import { Fragment } from "react";
import { useOpenMessageLink } from "@/components/ai-elements/use-open-message-link";
import { Text } from "@/components/ui/text";
import { showLinkMenu } from "@/lib/link-menu";
import { LINK_COLOR } from "@/lib/theme";
import { splitWebLinks } from "../../utils/splitWebLinks";

/** Message text as written, with its web addresses as links. A link takes its own touch, so holding it does not hold the message. */
export function LinkedText({
	children,
	className,
	selectable,
}: {
	children: string;
	className?: string;
	selectable?: boolean;
}) {
	const openLink = useOpenMessageLink();
	return (
		<Text className={className} selectable={selectable}>
			{splitWebLinks(children).map(({ text, isLink }, index) => {
				const key = `${index}:${text}`;
				if (!isLink) return <Fragment key={key}>{text}</Fragment>;
				return (
					<Text
						accessibilityRole="link"
						className={className}
						key={key}
						onLongPress={() => {
							void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
							showLinkMenu(text);
						}}
						onPress={() => openLink(text)}
						style={{ color: LINK_COLOR, textDecorationLine: "underline" }}
					>
						{text}
					</Text>
				);
			})}
		</Text>
	);
}
