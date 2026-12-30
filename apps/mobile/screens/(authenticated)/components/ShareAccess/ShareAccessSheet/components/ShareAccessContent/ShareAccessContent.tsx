import { useLingui } from "@lingui/react/macro";
import {
	type ShareGrantee,
	type ShareGranteeRef,
	type SharePerson,
	type ShareRoleOption,
	sortGrantees,
} from "@superset/shared/sharing";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Check, Link2, Search } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { ShareLoadNotice } from "../../../components/ShareLoadNotice";
import type { GeneralAccess, ShareLoad } from "../../../types";
import { granteeRefOf } from "../../../utils/granteeRefOf";
import { GeneralAccessRow } from "../GeneralAccessRow";
import { GranteeRow } from "../GranteeRow";
import { OwnerRow } from "../OwnerRow";

const COPIED_MS = 1500;
/** The people list scrolls on its own past this share of the screen, so the rest stays in view. */
const PEOPLE_MAX_HEIGHT = 0.42;

export interface ShareAccessContentProps {
	linkUrl: string | null;
	owner: SharePerson | null;
	/** Who has access: the owner, the grantees and general access. */
	load: ShareLoad;
	currentUserId: string | undefined;
	grantees: ShareGrantee[];
	canManage: boolean;
	readOnlyNote: string;
	roles: ShareRoleOption[];
	general: GeneralAccess;
	/** Shown after general access, such as a page's shared version. */
	extra?: ReactNode;
	onInvite: () => void;
	/** Opens the general access sheet: who can open it, or what they can do. */
	onOpenGeneral: (mode: "who" | "level") => void;
	onOpenGrantee: (grantee: ShareGranteeRef) => void;
}

export function ShareAccessContent({
	linkUrl,
	owner,
	load,
	currentUserId,
	grantees,
	canManage,
	readOnlyNote,
	roles,
	general,
	extra,
	onInvite,
	onOpenGrantee,
	onOpenGeneral,
}: ShareAccessContentProps) {
	const { t } = useLingui();
	const { height } = useWindowDimensions();
	const [copied, setCopied] = useState(false);

	const row = (grantee: ShareGrantee) => {
		const ref = granteeRefOf(grantee);
		return (
			<GranteeRow
				key={JSON.stringify(ref)}
				grantee={grantee}
				roles={roles}
				isYou={grantee.kind === "user" && grantee.userId === currentUserId}
				canManage={canManage}
				onPress={() => onOpenGrantee(ref)}
			/>
		);
	};

	const copyLink = async () => {
		if (!linkUrl) return;
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
		await Clipboard.setStringAsync(linkUrl);
		setCopied(true);
		setTimeout(() => setCopied(false), COPIED_MS);
	};

	return (
		<ScrollView
			className="bg-background flex-1"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerClassName="px-4 pb-6 pt-2"
		>
			{canManage ? (
				<Pressable
					accessibilityRole="search"
					accessibilityLabel={t({ message: "Add people" })}
					onPress={onInvite}
					className="bg-muted mb-3 h-11 flex-row items-center gap-2 rounded-xl px-3 active:opacity-70"
				>
					<Icon as={Search} className="text-muted-foreground size-4" />
					<Text className="text-muted-foreground text-base">
						{t({ message: "Add people or teams by name or email" })}
					</Text>
				</Pressable>
			) : null}

			{load.state === "ready" ? (
				<>
					<ScrollView
						style={{ maxHeight: Math.round(height * PEOPLE_MAX_HEIGHT) }}
						nestedScrollEnabled
					>
						{owner ? (
							<OwnerRow owner={owner} isYou={owner.userId === currentUserId} />
						) : (
							<Text className="text-muted-foreground py-2 text-xs">
								{t({ message: "The owner's account no longer exists." })}
							</Text>
						)}
						{sortGrantees(grantees).map(row)}
					</ScrollView>
					{!canManage ? (
						<Text className="text-muted-foreground mt-2 text-xs">
							{readOnlyNote}
						</Text>
					) : null}

					<View className="border-border -mx-4 mt-4 border-t px-4 pt-4">
						<Text className="text-muted-foreground mb-1 text-[15px]">
							{t({ message: "General access" })}
						</Text>
						<GeneralAccessRow
							general={general}
							roles={roles}
							canManage={canManage}
							onOpenWho={() => onOpenGeneral("who")}
							onOpenLevel={() => onOpenGeneral("level")}
						/>
					</View>

					{extra ? <View className="mt-3">{extra}</View> : null}
				</>
			) : (
				<ShareLoadNotice
					load={load}
					failedMessage={t({ message: "Could not check who has access" })}
				/>
			)}

			<Pressable
				accessibilityRole="button"
				disabled={!linkUrl}
				onPress={() => void copyLink()}
				className={cn(
					"bg-primary mt-5 h-12 flex-row items-center justify-center gap-2 rounded-xl active:opacity-80",
					!linkUrl && "opacity-50",
				)}
			>
				<Icon
					as={copied ? Check : Link2}
					className="text-primary-foreground size-4"
				/>
				<Text className="text-primary-foreground text-base font-semibold">
					{copied ? t({ message: "Copied" }) : t({ message: "Copy link" })}
				</Text>
			</Pressable>
		</ScrollView>
	);
}
