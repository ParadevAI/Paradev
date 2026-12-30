import { useLingui } from "@lingui/react/macro";
import {
	type InviteNewMode,
	inviteSuggestions,
	type ShareAddRequest,
	type ShareDirectory,
	type ShareGrantee,
	type ShareGranteeRef,
	type ShareRoleOption,
	type StagedPick,
	stagedKey,
} from "@superset/shared/sharing";
import * as Haptics from "expo-haptics";
import {
	type NativeStackNavigationProp,
	Stack,
	useNavigation,
	useRouter,
} from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { HeaderToolbar } from "@/lib/navigation";
import type { ShareLoad } from "../types";
import {
	InviteSearchBar,
	type InviteSearchBarHandle,
} from "./components/InviteSearchBar";
import { InviteSuggestions } from "./components/InviteSuggestions";

interface ShareInviteScreenProps {
	directory: ShareDirectory;
	directoryLoad: ShareLoad;
	grantees: ShareGrantee[];
	ownerId: string | null;
	organizationName: string;
	inviteNew: InviteNewMode;
	roles: ShareRoleOption[];
	defaultRole: string;
	onUpgrade: () => void;
	/** Shares with one role's worth of picks; resolves true once they have access. */
	onSubmit: (request: ShareAddRequest) => Promise<boolean>;
}

export function ShareInviteScreen({
	directory,
	directoryLoad,
	grantees,
	ownerId,
	organizationName,
	inviteNew,
	roles,
	defaultRole,
	onUpgrade,
	onSubmit,
}: ShareInviteScreenProps) {
	const { t } = useLingui();
	const router = useRouter();
	const navigation =
		useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
	const searchBarRef = useRef<InviteSearchBarHandle>(null);
	const [query, setQuery] = useState("");
	const [staged, setStaged] = useState<StagedPick[]>([]);
	const [pickRoles, setPickRoles] = useState<Record<string, string>>({});
	const [inviteError, setInviteError] = useState(false);
	const [busy, setBusy] = useState(false);

	// The search bar only exists once the push has finished.
	useEffect(
		() =>
			navigation.addListener("transitionEnd", (event) => {
				if (!event.data.closing) searchBarRef.current?.focus();
			}),
		[navigation],
	);

	const items = useMemo(
		() =>
			inviteSuggestions({
				query,
				directory,
				grantees,
				staged,
				ownerId,
				inviteNew,
			}),
		[query, directory, grantees, staged, ownerId, inviteNew],
	);

	const roleOf = (pick: StagedPick) =>
		pickRoles[stagedKey(pick)] ?? defaultRole;

	const toggle = (pick: StagedPick) => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
		const key = stagedKey(pick);
		setStaged((current) =>
			current.some((p) => stagedKey(p) === key)
				? current.filter((p) => stagedKey(p) !== key)
				: [...current, pick],
		);
		setInviteError(false);
		if (query) {
			searchBarRef.current?.clearText();
			setQuery("");
		}
	};

	const submit = async () => {
		if (!staged.length || busy) return;
		setBusy(true);
		const groups = [...new Set(staged.map(roleOf))];
		let shared = true;
		for (const role of groups) {
			const picks = staged.filter((pick) => roleOf(pick) === role);
			shared = await onSubmit({
				grantees: picks.flatMap((p): ShareGranteeRef[] =>
					p.kind === "user"
						? [{ kind: "user", userId: p.person.userId }]
						: p.kind === "team"
							? [{ kind: "team", teamId: p.team.teamId }]
							: [],
				),
				emails: picks.flatMap((p) => (p.kind === "email" ? [p.email] : [])),
				role,
			});
			if (!shared) break;
			const done = new Set(picks.map(stagedKey));
			setStaged((current) => current.filter((p) => !done.has(stagedKey(p))));
		}
		setBusy(false);
		if (shared) router.back();
	};

	const newPeople = staged.some((p) => p.kind === "email");
	const pickCount = staged.length;

	return (
		<>
			<Stack.Screen
				options={{
					title: pickCount
						? t({ message: `Invite (${pickCount})` })
						: t({ message: "Invite" }),
				}}
			/>
			<HeaderToolbar placement="right">
				<HeaderToolbar.Button
					accessibilityLabel={
						newPeople ? t({ message: "Invite" }) : t({ message: "Share" })
					}
					icon="submit"
					variant={staged.length ? "prominent" : "plain"}
					disabled={!staged.length || busy}
					onPress={() => void submit()}
				/>
			</HeaderToolbar>
			<InviteSearchBar
				ref={searchBarRef}
				placeholder={t({ message: "Names, emails, or teams" })}
				onChangeText={(text) => {
					setQuery(text);
					setInviteError(false);
				}}
				onCancel={() => setQuery("")}
			/>

			<InviteSuggestions
				items={items}
				load={directoryLoad}
				searching={query !== ""}
				organizationName={organizationName}
				roles={roles}
				roleOf={roleOf}
				showInvalidError={inviteError}
				onToggle={(pick) =>
					pick.kind === "email" && inviteNew === "upgrade"
						? onUpgrade()
						: toggle(pick)
				}
				onPickRole={(key, role) =>
					setPickRoles((all) => ({ ...all, [key]: role }))
				}
				onInvalidPress={() => setInviteError(true)}
			/>
		</>
	);
}
