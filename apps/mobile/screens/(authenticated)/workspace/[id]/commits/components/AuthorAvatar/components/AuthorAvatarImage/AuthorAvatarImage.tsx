import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";

export function AuthorAvatarImage({
	name,
	url,
	size,
}: {
	name: string;
	url: string | null;
	size: number;
}) {
	const [failed, setFailed] = useState(false);
	const dimensions = { width: size, height: size, borderRadius: size / 2 };

	if (!url || failed) {
		return (
			<View className="bg-muted items-center justify-center" style={dimensions}>
				<Text
					className="text-muted-foreground font-semibold"
					style={{ fontSize: size * 0.55, lineHeight: size }}
				>
					{(name.trim()[0] ?? "?").toUpperCase()}
				</Text>
			</View>
		);
	}
	return (
		<Image
			source={{ uri: url }}
			style={dimensions}
			onError={() => setFailed(true)}
		/>
	);
}
