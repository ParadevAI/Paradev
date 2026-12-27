import { Trans, useLingui } from "@lingui/react/macro";
import { type Chat, type ChatState, myDevs } from "@superset/chats-core";
import { errorMessage } from "@superset/i18n/errors";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LuPencil } from "react-icons/lu";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";
import { PersonFace } from "renderer/routes/_authenticated/_dashboard/chats/components/PersonFace";
import { useChats } from "renderer/routes/_authenticated/_dashboard/chats/hooks/useChats";

const HEADING = "px-1 pb-1 font-medium text-muted-foreground text-xs";
const ROW = "flex items-center gap-2.5 rounded-lg px-1 py-1";

interface ChatPeoplePageProps {
	state: ChatState;
	chat: Chat;
	onEditDev: (devId: string) => void;
}

/** Who is in the chat, its Devs and its people, with the ways to add, remove or leave. */
export function ChatPeoplePage({
	state,
	chat,
	onEditDev,
}: ChatPeoplePageProps) {
	const { t } = useLingui();
	const chats = useChats();
	const navigate = useNavigate();
	const [busyId, setBusyId] = useState<string | null>(null);
	const isGroup = chat.kind === "group";
	const isOwner = chat.ownerIds.includes(state.meId);
	const devs = chat.devIds.flatMap((id) => state.devs[id] ?? []);
	const people = chat.memberIds.flatMap((id) => state.members[id] ?? []);
	const addableDevs = isGroup
		? myDevs(state).filter((dev) => !chat.devIds.includes(dev.id))
		: [];
	const members = cloudTrpc.organization.listMembers.useQuery(undefined, {
		enabled: isGroup,
	});
	const candidates = isGroup
		? (members.data ?? [])
				.map((member) => member.user)
				.filter((person) => !chat.memberIds.includes(person.id))
		: [];

	const add = (userId: string) => {
		setBusyId(userId);
		apiTrpcClient.chats.addMember
			.mutate({ groupId: chat.id, userId })
			.catch((error: unknown) =>
				toast.error(
					errorMessage(error, t({ message: "Couldn't add them to the group" })),
				),
			)
			.finally(() => setBusyId(null));
	};
	const remove = (userId: string) => {
		setBusyId(userId);
		apiTrpcClient.chats.removeMember
			.mutate({ groupId: chat.id, userId })
			.then(() => {
				if (userId === state.meId) void navigate({ to: "/chats" });
			})
			.catch((error: unknown) =>
				toast.error(
					errorMessage(
						error,
						userId === state.meId
							? t({ message: "Couldn't leave the group" })
							: t({ message: "Couldn't remove them from the group" }),
					),
				),
			)
			.finally(() => setBusyId(null));
	};

	return (
		<div className="flex flex-col gap-6 px-4 pb-8">
			<section className="flex flex-col gap-1">
				<h3 className={HEADING}>
					<Trans>Devs</Trans>
				</h3>
				{devs.map((dev) => (
					<div key={dev.id} className={ROW}>
						<DevFace devId={dev.id} size={28} />
						<div className="min-w-0 flex-1">
							<div className="truncate font-medium text-sm">{dev.name}</div>
							{dev.description && (
								<div className="truncate text-muted-foreground text-xs">
									{dev.description}
								</div>
							)}
						</div>
						{isGroup && dev.ownerId === state.meId && (
							<Button
								size="xs"
								variant="ghost"
								onClick={() =>
									chats?.actions.setDevInGroup(chat.id, dev.id, false)
								}
							>
								<Trans>Remove</Trans>
							</Button>
						)}
						{isGroup &&
							dev.kind === "added" &&
							(chat.devAddedBy?.[dev.id] === state.meId || isOwner) && (
								<Button
									size="xs"
									variant="ghost"
									onClick={() =>
										void chats?.actions.removeAddedDev(chat.id, dev.id)
									}
								>
									<Trans>Remove</Trans>
								</Button>
							)}
						{dev.descriptionText !== undefined && (
							<button
								type="button"
								aria-label={t({ message: `Edit ${dev.name}` })}
								onClick={() => onEditDev(dev.id)}
								className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
							>
								<LuPencil className="size-3.5" />
							</button>
						)}
					</div>
				))}
				{isGroup && (
					<Button
						size="xs"
						variant="outline"
						className="mt-1 self-start"
						onClick={() =>
							void navigate({
								to: "/chats/devs",
								search: { groupId: chat.id },
							})
						}
					>
						<Trans>Add a ready-made Dev</Trans>
					</Button>
				)}
			</section>
			{addableDevs.length > 0 && (
				<section className="flex flex-col gap-1">
					<h3 className={HEADING}>
						<Trans>Add your Devs</Trans>
					</h3>
					<p className="px-1 pb-1 text-muted-foreground text-xs">
						<Trans>
							You can @ a Dev you add. Other people here reach it through the
							group's Dev.
						</Trans>
					</p>
					{addableDevs.map((dev) => (
						<div key={dev.id} className={ROW}>
							<DevFace devId={dev.id} size={28} />
							<span className="min-w-0 flex-1 truncate text-sm">
								{dev.name}
							</span>
							<Button
								size="xs"
								variant="outline"
								onClick={() =>
									chats?.actions.setDevInGroup(chat.id, dev.id, true)
								}
							>
								<Trans>Add</Trans>
							</Button>
						</div>
					))}
				</section>
			)}
			<section className="flex flex-col gap-1">
				<h3 className={HEADING}>
					<Trans>People</Trans>
				</h3>
				{people.map((person) => (
					<div key={person.id} className={ROW}>
						<PersonFace personId={person.id} name={person.name} size="sm" />
						<span className="min-w-0 flex-1 truncate text-sm">
							{person.name}
						</span>
						{isGroup && isOwner && person.id !== state.meId && (
							<Button
								size="xs"
								variant="ghost"
								disabled={busyId === person.id}
								onClick={() => remove(person.id)}
							>
								<Trans>Remove</Trans>
							</Button>
						)}
					</div>
				))}
			</section>
			{candidates.length > 0 && (
				<section className="flex flex-col gap-1">
					<h3 className={HEADING}>
						<Trans>Add people</Trans>
					</h3>
					{candidates.map((person) => (
						<div key={person.id} className={ROW}>
							<Avatar size="sm" fullName={person.name} image={person.image} />
							<span className="min-w-0 flex-1 truncate text-sm">
								{person.name}
							</span>
							<Button
								size="xs"
								variant="outline"
								disabled={busyId === person.id}
								onClick={() => add(person.id)}
							>
								<Trans>Add</Trans>
							</Button>
						</div>
					))}
				</section>
			)}
			{isGroup && (!isOwner || people.length > 1) && (
				<Button
					variant="ghost"
					className="justify-start self-start px-1 text-destructive hover:text-destructive"
					disabled={busyId === state.meId}
					onClick={() => remove(state.meId)}
				>
					<Trans>Leave group</Trans>
				</Button>
			)}
		</div>
	);
}
