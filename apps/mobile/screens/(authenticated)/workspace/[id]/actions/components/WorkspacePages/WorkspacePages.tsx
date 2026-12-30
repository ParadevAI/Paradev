import { Trans } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { useWorkspacePagesQuery } from "@/screens/(authenticated)/pages/hooks/usePages";
import { PageCard } from "../../../components/PageCard";

/** The pages this workspace published, as Cursor's grid of cards. */
export function WorkspacePages({
	workspaceId,
}: {
	workspaceId: string | null;
}) {
	const router = useRouter();
	const pages = useWorkspacePagesQuery(workspaceId);
	const items = pages.items;

	if (items.length === 0) return null;

	return (
		<View>
			<Text className="text-muted-foreground mt-9 pb-3 text-[15px]">
				<Trans>Pages</Trans>
			</Text>
			<View className="flex-row flex-wrap justify-between gap-y-4">
				{items.map((page) => (
					<PageCard
						key={page.id}
						page={page}
						// replace, not push: this is a form sheet, and a page pushed inside it
						// opens as a sliver of a sheet instead of taking the screen.
						onPress={() =>
							router.replace({
								pathname: "/(authenticated)/pages/[slug]",
								params: { slug: page.slug },
							})
						}
					/>
				))}
			</View>
		</View>
	);
}
