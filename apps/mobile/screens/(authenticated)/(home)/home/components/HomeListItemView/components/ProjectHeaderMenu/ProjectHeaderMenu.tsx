import { useLingui } from "@lingui/react/macro";
import { Link } from "expo-router";
import { View } from "react-native";
import type { ProjectHeaderMenuProps } from "./ProjectHeaderMenu.types";

export function ProjectHeaderMenu({
	sections,
	current,
	canCreate,
	onMove,
	onCreate,
	children,
}: ProjectHeaderMenuProps) {
	const { t } = useLingui();
	const currentGroupName = sections.find(
		(section) => section.id === current,
	)?.name;
	// The header's own controls take the taps; the Link exists solely because
	// Link.Menu must be a direct child of Link, so tap is a no-op here.
	return (
		<Link
			href="/(authenticated)/(home)"
			onPress={(event) => event.preventDefault()}
			asChild
		>
			<Link.Trigger>
				<View collapsable={false}>{children}</View>
			</Link.Trigger>
			<Link.Menu title={t({ message: "Section" })}>
				{sections.map((section) => (
					<Link.MenuAction
						key={section.id}
						isOn={section.id === current}
						onPress={() => onMove(section.id)}
					>
						{section.name}
					</Link.MenuAction>
				))}
				{currentGroupName ? (
					<Link.MenuAction onPress={() => onMove(null)}>
						{t({ message: `Remove from ${currentGroupName}` })}
					</Link.MenuAction>
				) : null}
				<Link.Menu inline>
					<Link.MenuAction icon="plus" disabled={!canCreate} onPress={onCreate}>
						{t({ message: "New section…" })}
					</Link.MenuAction>
				</Link.Menu>
			</Link.Menu>
		</Link>
	);
}
