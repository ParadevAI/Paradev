import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

export function ProjectAvatar({
	name,
	iconUrl,
	size,
}: {
	name?: string | null;
	iconUrl?: string | null;
	size: number;
}) {
	const theme = useTheme();
	const [failedUrl, setFailedUrl] = useState<string | null>(null);
	const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
	const radius = size * 0.28;
	const initial = (name ?? "P").charAt(0).toUpperCase();
	const showImage = !!iconUrl && iconUrl !== failedUrl;
	const loaded = showImage && iconUrl === loadedUrl;

	return (
		<View
			className="items-center justify-center overflow-hidden"
			style={{
				width: size,
				height: size,
				borderRadius: radius,
				backgroundColor: loaded ? undefined : theme.muted,
			}}
		>
			{loaded ? null : (
				<Text
					allowFontScaling={false}
					className="font-bold"
					style={{
						fontSize: size * 0.45,
						lineHeight: size,
						width: size,
						textAlign: "center",
						color: theme.mutedForeground,
					}}
				>
					{initial}
				</Text>
			)}
			{showImage ? (
				<Image
					source={{ uri: iconUrl }}
					onLoad={() => setLoadedUrl(iconUrl)}
					onError={() => setFailedUrl(iconUrl)}
					style={{ position: "absolute", width: size, height: size }}
				/>
			) : null}
		</View>
	);
}
