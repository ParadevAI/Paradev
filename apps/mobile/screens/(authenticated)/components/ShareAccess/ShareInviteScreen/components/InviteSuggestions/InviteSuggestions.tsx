import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import {
	pickOf,
	type ShareRoleOption,
	type StagedPick,
	type SuggestionItem,
	stagedKey,
} from "@superset/shared/sharing";
import { Lock, UserPlus, Users } from "lucide-react-native";
import { ScrollView } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { ShareLoadNotice } from "../../../components/ShareLoadNotice";
import { ValueMenu } from "../../../components/ValueMenu";
import type { ShareLoad } from "../../../types";
import { SuggestionRow } from "../SuggestionRow";

export function InviteSuggestions({
	items,
	load,
	searching,
	organizationName,
	roles,
	roleOf,
	showInvalidError,
	onToggle,
	onPickRole,
	onInvalidPress,
}: {
	items: SuggestionItem[];
	/** Until the members and teams are known, no search result is an answer. */
	load: ShareLoad;
	searching: boolean;
	organizationName: string;
	roles: ShareRoleOption[];
	roleOf: (pick: StagedPick) => string;
	showInvalidError: boolean;
	onToggle: (pick: StagedPick) => void;
	onPickRole: (key: string, role: string) => void;
	onInvalidPress: () => void;
}) {
	const { t } = useLingui();

	const roleMenu = (item: SuggestionItem) => {
		const pick = pickOf(item);
		if (!pick || roles.length < 2) return null;
		const key = stagedKey(pick);
		const current =
			roles.find((option) => option.id === roleOf(pick)) ?? roles[0];
		return (
			<ValueMenu
				label={current?.label}
				a11yLabel={t({ message: "Access for this person" })}
				size={14}
				chevron="upDown"
				items={roles.map((option) => ({
					key: option.id,
					label: option.label,
					checked: option.id === current?.id,
					onSelect: () => onPickRole(key, option.id),
				}))}
			/>
		);
	};

	return (
		<ScrollView
			className="bg-background flex-1"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerClassName="px-4 pb-10 pt-2"
			keyboardShouldPersistTaps="handled"
			keyboardDismissMode="on-drag"
		>
			{load.state === "ready" ? null : (
				<ShareLoadNotice
					load={load}
					failedMessage={t({ message: "Could not load members." })}
				/>
			)}
			{(load.state === "ready" ? items : []).map((item, index) => {
				const key = `${item.kind}-${index}`;
				switch (item.kind) {
					case "section":
						return (
							<Text
								key={key}
								className={cn(
									"text-muted-foreground mb-1 text-[15px]",
									index > 0 && "mt-4",
								)}
							>
								{item.section === "invite"
									? t({ message: `Invite to ${organizationName}` })
									: item.section === "teams"
										? t({ message: "Teams" })
										: searching
											? t({ message: "People" })
											: t({ message: "Suggested" })}
							</Text>
						);
					case "heading":
						return (
							<Text
								key={key}
								className="text-muted-foreground pt-2 pb-1 text-xs"
							>
								{t({ message: "Keep typing an email to invite" })}
							</Text>
						);
					case "empty":
						return (
							<Text key={key} className="text-muted-foreground py-2.5 text-xs">
								{t({
									message: `No one in ${organizationName} matches. Type a full email to invite someone new.`,
								})}
							</Text>
						);
					case "blocked":
						return (
							<SuggestionRow
								key={key}
								icon={Lock}
								title={t({ message: `Invite to ${organizationName}` })}
								detail={t({
									message: `Only ${organizationName} admins can invite new people`,
								})}
								disabled
							/>
						);
					case "team":
						return (
							<SuggestionRow
								key={`team:${item.team.teamId}`}
								icon={Users}
								title={item.team.name}
								detail={t({
									message: plural(item.team.memberIds.length, {
										one: "# person",
										other: "# people",
									}),
								})}
								trailing={
									item.hasAccess ? t({ message: "Has access" }) : undefined
								}
								selected={item.hasAccess ? undefined : item.selected}
								accessory={item.selected ? roleMenu(item) : null}
								disabled={item.hasAccess}
								onPress={() => onToggle({ kind: "team", team: item.team })}
							/>
						);
					case "member":
						return (
							<SuggestionRow
								key={`user:${item.person.userId}`}
								person={item.person}
								title={item.person.name}
								detail={item.person.email}
								trailing={
									item.hasAccess ? t({ message: "Has access" }) : undefined
								}
								selected={item.hasAccess ? undefined : item.selected}
								accessory={item.selected ? roleMenu(item) : null}
								disabled={item.hasAccess}
								onPress={() => onToggle({ kind: "user", person: item.person })}
							/>
						);
					case "invite":
						return (
							<SuggestionRow
								key={`email:${item.email}`}
								icon={UserPlus}
								dashed
								title={item.email}
								detail={t({
									message: `Gets an invite to join ${organizationName}`,
								})}
								trailing={item.invited ? t({ message: "Invited" }) : undefined}
								selected={item.invited ? undefined : item.selected}
								accessory={item.selected ? roleMenu(item) : null}
								disabled={item.invited}
								onPress={() => onToggle({ kind: "email", email: item.email })}
							/>
						);
					case "invalid":
						return (
							<SuggestionRow
								key={key}
								icon={UserPlus}
								dashed
								title={item.text}
								error={
									showInvalidError
										? t({ message: "Enter a full email address" })
										: undefined
								}
								onPress={onInvalidPress}
							/>
						);
				}
				return null;
			})}
		</ScrollView>
	);
}
