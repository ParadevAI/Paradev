import { Trans, useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	THREAD_STATUSES,
	type ThreadStatus,
	threadStatus,
	threadsOf,
} from "@superset/chats-core";
import { useFormat } from "@superset/i18n/react";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { useEffect, useRef } from "react";
import { LuLoaderCircle } from "react-icons/lu";
import { LoadFailed } from "../../../../../../../LoadFailed";
import { ThreadRow } from "../ThreadRow";

/** Enough to say what each asks without loading a long list at once. */
const QUESTIONS_LOADED = 5;

export interface ThreadListProps {
	state: ChatState;
	chat: Chat;
	now: Date;
	onOpen: (threadId: string) => void;
	onLoad: (threadId: string) => Promise<void>;
	/** Loads the threads before those listed; rejects when it cannot. */
	onLoadMore: () => Promise<void>;
}

/** A chat's threads by what they wait for, and older ones as the list scrolls. */
export function ThreadList({
	state,
	chat,
	now,
	onOpen,
	onLoad,
	onLoadMore,
}: ThreadListProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const threads = threadsOf(state, chat.id);
	const older = state.olderThreads?.[chat.id];
	const labels: Record<ThreadStatus, string> = {
		needsYou: t({ message: "Needs you" }),
		running: t({ message: "Running" }),
		waiting: t({ message: "Waiting", context: "threads" }),
		done: t({ message: "Done", context: "threads" }),
	};
	const groups = THREAD_STATUSES.map((status) => ({
		status,
		threads: threads.filter((thread) => threadStatus(state, thread) === status),
	})).filter((group) => group.threads.length > 0);

	const asking = (
		groups.find(({ status }) => status === "needsYou")?.threads ?? []
	)
		.filter(({ id }) => !state.threadMessages?.[id])
		.slice(0, QUESTIONS_LOADED)
		.map(({ id }) => id)
		.join();
	useEffect(() => {
		for (const id of asking ? asking.split(",") : [])
			onLoad(id).catch(() => {});
	}, [asking, onLoad]);

	const sentinel = useRef<HTMLDivElement>(null);
	const canLoad = !!older?.hasMore && !older.loading && !older.failed;
	useEffect(() => {
		const end = sentinel.current;
		if (!end || !canLoad) return;
		const observer = new IntersectionObserver(([entry]) => {
			if (entry?.isIntersecting) onLoadMore().catch(() => {});
		});
		observer.observe(end);
		return () => observer.disconnect();
	}, [canLoad, onLoadMore]);

	if (threads.length === 0 && !older?.hasMore) {
		return (
			<p className="px-3 py-6 text-center text-muted-foreground text-sm">
				<Trans>No threads yet.</Trans>
			</p>
		);
	}
	return (
		<div className="flex flex-col gap-3">
			{groups.map((group) => (
				<section key={group.status}>
					<h3 className="flex gap-1.5 px-2 pt-1 pb-1 font-medium text-muted-foreground text-xs">
						{labels[group.status]}
						{(group.status !== "done" || !older?.hasMore) && (
							<span className="font-normal tabular-nums">
								{formatNumber(group.threads.length)}
							</span>
						)}
					</h3>
					<ul className="flex flex-col">
						{group.threads.map((thread) => (
							<ThreadRow
								key={thread.id}
								state={state}
								thread={thread}
								status={group.status}
								isGroup={chat.kind === "group"}
								now={now}
								onOpen={() => onOpen(thread.id)}
							/>
						))}
					</ul>
				</section>
			))}
			{older?.failed ? (
				<LoadFailed onRetry={() => void onLoadMore().catch(() => {})}>
					<Trans>Couldn't load more threads.</Trans>
				</LoadFailed>
			) : (
				older?.hasMore && (
					<div
						ref={sentinel}
						className="flex h-8 items-center justify-center text-muted-foreground"
					>
						{older.loading && (
							<SpinningIcon
								icon={LuLoaderCircle}
								className="size-4 animate-spin"
							/>
						)}
					</div>
				)
			)}
		</div>
	);
}
