import { useLingui } from "@lingui/react/macro";
import type { ShareGrantee, ShareRoleOption } from "@superset/shared/sharing";
import { Trash2 } from "lucide-react-native";
import { ScrollView } from "react-native";
import { Icon } from "@/components/ui/icon";
import { ListRow } from "../../../../ListRow";
import { ListRowCheck } from "../../../../ListRowCheck";

export function GranteeAccessList({
	grantee,
	roles,
	onSetRole,
	onRemove,
}: {
	grantee: ShareGrantee | undefined;
	roles: ShareRoleOption[];
	/** Absent where there is only one role. */
	onSetRole?: (role: string) => void;
	onRemove: () => void;
}) {
	const { t } = useLingui();
	const current = roles.find((role) => role.id === grantee?.role) ?? roles[0];

	return (
		<ScrollView
			className="bg-background flex-1"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerClassName="px-4 pb-10 pt-2"
		>
			{grantee
				? roles.map((role) => (
						<ListRow
							key={role.id}
							label={role.label}
							subtitle={role.description}
							trailing={<ListRowCheck visible={role.id === current?.id} />}
							onPress={
								onSetRole && role.id !== current?.id
									? () => onSetRole(role.id)
									: undefined
							}
						/>
					))
				: null}
			{grantee ? (
				<ListRow
					icon={<Icon as={Trash2} className="text-destructive size-[18px]" />}
					label={
						grantee.kind === "invitation"
							? t({ message: "Cancel invite" })
							: t({ message: "Remove" })
					}
					destructive
					isLast
					onPress={onRemove}
				/>
			) : null}
		</ScrollView>
	);
}
