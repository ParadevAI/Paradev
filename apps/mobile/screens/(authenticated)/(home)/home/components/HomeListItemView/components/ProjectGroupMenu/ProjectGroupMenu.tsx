import { useLingui } from "@lingui/react/macro";
import { Link } from "expo-router";
import { View } from "react-native";
import type { ProjectGroupMenuProps } from "./ProjectGroupMenu.types";

export function ProjectGroupMenu({
	canCreate,
	onRename,
	onCreate,
	onRemove,
	children,
}: ProjectGroupMenuProps) {
	const { t } = useLingui();
	// The label takes the taps; the Link exists solely because Link.Menu must
	// be a direct child of Link, so tap is a no-op here.
	return (
		<Link
			href="/(authenticated)/(home)"
			onPress={(event) => event.preventDefault()}
			asChild
		>
			<Link.Trigger>
				<View collapsable={false}>{children}</View>
			</Link.Trigger>
			<Link.Menu>
				<Link.MenuAction icon="pencil" onPress={onRename}>
					{t({ message: "Rename" })}
				</Link.MenuAction>
				<Link.MenuAction icon="plus" disabled={!canCreate} onPress={onCreate}>
					{t({ message: "New section" })}
				</Link.MenuAction>
				<Link.Menu inline>
					<Link.MenuAction icon="xmark" onPress={onRemove}>
						{t({ message: "Remove section" })}
					</Link.MenuAction>
				</Link.Menu>
			</Link.Menu>
		</Link>
	);
}
