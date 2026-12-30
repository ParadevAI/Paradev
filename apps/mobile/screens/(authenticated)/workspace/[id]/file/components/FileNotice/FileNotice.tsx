import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";

/** Why the viewer has no contents to show. */
export function FileNotice({ children }: { children: ReactNode }) {
	return (
		<View className="items-center px-10 py-20">
			<Text className="text-muted-foreground text-center text-sm">
				{children}
			</Text>
		</View>
	);
}
