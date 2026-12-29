import type { ShareRoleOption } from "@superset/shared/sharing";
import { ScrollView } from "react-native";
import { Icon } from "@/components/ui/icon";
import { ListRow } from "../../../../ListRow";
import { ListRowCheck } from "../../../../ListRowCheck";
import { OrganizationAvatar } from "../../../../OrganizationAvatar";
import type { GeneralAccess } from "../../../types";

export function GeneralAccessOptions({
	mode,
	general,
	roles,
	onChooseWho,
	onChooseLevel,
}: {
	mode: "who" | "level";
	general: GeneralAccess;
	roles: ShareRoleOption[];
	onChooseWho: (value: string) => void;
	onChooseLevel: (role: string) => void;
}) {
	const role = general.role;

	return (
		<ScrollView
			className="bg-background flex-1"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerClassName="px-4 pb-10 pt-2"
		>
			{mode === "who"
				? general.options.map((option, index) => (
						<ListRow
							key={option.value}
							icon={
								option.organization ? (
									<OrganizationAvatar
										name={option.organization.name}
										logo={option.organization.logo}
										size={22}
									/>
								) : (
									<Icon
										as={option.icon}
										className="text-foreground size-[18px]"
									/>
								)
							}
							label={option.label}
							subtitle={option.description}
							trailing={
								<ListRowCheck visible={option.value === general.value} />
							}
							isLast={index === general.options.length - 1}
							onPress={() => onChooseWho(option.value)}
						/>
					))
				: roles.map((option, index) => (
						<ListRow
							key={option.id}
							label={option.label}
							subtitle={option.description}
							trailing={<ListRowCheck visible={option.id === role?.value} />}
							isLast={index === roles.length - 1}
							onPress={() => onChooseLevel(option.id)}
						/>
					))}
		</ScrollView>
	);
}
