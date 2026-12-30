import { Trans, useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { HeaderToolbar } from "@/lib/navigation";
import { useWorkspacePagesQuery } from "@/screens/(authenticated)/pages/hooks/usePages";
import { PageCard } from "../components/PageCard";

export function WorkspacePagesSheet() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const pages = useWorkspacePagesQuery(id ?? null);

	return (
		<>
			<Stack.Screen options={{ title: t({ message: "Pages" }) }} />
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
				{pages.items.length > 0 ? (
					<View className="flex-row flex-wrap justify-between gap-y-4">
						{pages.items.map((page) => (
							<PageCard
								key={page.id}
								page={page}
								onPress={() =>
									router.replace({
										pathname: "/(authenticated)/pages/[slug]",
										params: { slug: page.slug },
									})
								}
							/>
						))}
					</View>
				) : pages.isPending ? (
					<Spinner className="mt-6 size-5 self-center" />
				) : pages.isError ? (
					<Text className="text-muted-foreground mt-6 text-center text-[15px]">
						<Trans>Couldn't load pages</Trans>
					</Text>
				) : null}
			</ScrollView>
		</>
	);
}
