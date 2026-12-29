import { Image } from "expo-image";
import { FileText } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import type { OrgPage } from "@/screens/(authenticated)/pages/hooks/usePages";

export function PageCard({
	page,
	onPress,
}: {
	page: Pick<OrgPage, "title" | "slug" | "thumbnailUrl">;
	onPress: () => void;
}) {
	return (
		<Pressable
			accessibilityLabel={page.title ?? page.slug}
			accessibilityRole="button"
			className="w-[48%] active:opacity-60"
			onPress={onPress}
		>
			<View className="bg-secondary aspect-[11/8] w-full items-center justify-center overflow-hidden rounded-xl">
				{page.thumbnailUrl ? (
					<Image
						source={{ uri: page.thumbnailUrl }}
						style={{ height: "100%", width: "100%" }}
						contentFit="cover"
						contentPosition="top center"
						transition={120}
					/>
				) : (
					<Icon as={FileText} className="text-muted-foreground size-6" />
				)}
			</View>
			<Text className="mt-2 text-[13px] font-medium" numberOfLines={1}>
				{page.title ?? page.slug}
			</Text>
		</Pressable>
	);
}
