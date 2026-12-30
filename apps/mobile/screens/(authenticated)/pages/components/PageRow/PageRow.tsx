import { useRouter } from "expo-router";
import { usePageActions } from "../../hooks/usePageActions";
import type { OrgPage } from "../../hooks/usePages";
import { PageRowContent } from "./components/PageRowContent";
import { PageRowMenu } from "./components/PageRowMenu";

export function PageRow({
	page,
	variant = "row",
}: {
	page: OrgPage;
	variant?: "row" | "card";
}) {
	const router = useRouter();
	const actions = usePageActions(page);

	return (
		<PageRowMenu
			actions={actions}
			onShare={() =>
				router.push({
					pathname: "/(authenticated)/pages/[slug]/share",
					params: { slug: page.slug },
				})
			}
		>
			<PageRowContent
				page={page}
				variant={variant}
				onPress={() =>
					router.push({
						pathname: "/(authenticated)/pages/[slug]",
						params: { slug: page.slug },
					})
				}
			/>
		</PageRowMenu>
	);
}
