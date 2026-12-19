import type { Decorator } from "@storybook/react-vite";
import type {
	CommentStore,
	CommentThread,
	ComposedImage,
	PageComment,
	PageCommentUser,
} from "@superset/shared/page-comments";
import type { FrameRect } from "@superset/shared/page-comments-runtime";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
	CommentProvider,
	useComments,
} from "../../../providers/CommentProvider";
import { PRIYA, SERVED_VERSION, STORY_NOW } from "../../fixtures";

export interface CommentsScene {
	threads?: CommentThread[];
	isLoading?: boolean;
	user?: PageCommentUser;
	pageOwnerId?: string | null;
	panelOpen?: boolean;
	activeThreadId?: string;
	/** What the frame would report, for a story with no page behind it. */
	rects?: { id: string; rect: FrameRect | null }[];
	/** Replaces actions of the in-memory store, to spy on one or to make it hang or fail. */
	store?: Partial<CommentStore>;
}

const SCENE_NOW = new Date(STORY_NOW);

/** A comment store that keeps its threads in memory, so posting in a story shows the result. */
function useMemoryStore(scene: CommentsScene): CommentStore {
	const [threads, setThreads] = useState(scene.threads ?? []);
	const user = scene.user ?? PRIYA;
	const nextId = useRef(0);

	return useMemo(() => {
		const written = (
			body: string,
			attachments: ComposedImage[] = [],
		): PageComment => {
			nextId.current += 1;
			return {
				id: `story-comment-${nextId.current}`,
				authorName: user.name,
				authorImage: user.image,
				authorKind: "human",
				authorUserId: user.id,
				agentLabel: null,
				body,
				attachments: attachments.map((attachment) => ({
					fileId: attachment.fileId,
					name: attachment.name,
					contentType: attachment.contentType,
					url: attachment.previewUrl,
				})),
				createdAt: STORY_NOW,
			};
		};
		const update = (
			threadId: string,
			change: (thread: CommentThread) => CommentThread,
		) =>
			setThreads((current) =>
				current.map((thread) =>
					thread.id === threadId ? change(thread) : thread,
				),
			);
		return {
			threads,
			isLoading: scene.isLoading ?? false,
			createThread: async (input) => {
				const first = written(input.body, input.attachments);
				setThreads((current) => [
					...current,
					{
						id: `story-thread-${first.id}`,
						anchor: input.anchor ?? null,
						intent: input.intent ?? null,
						comments: [first],
						resolved: false,
						version: SERVED_VERSION,
						createdByUserId: user.id,
					},
				]);
			},
			addReply: async (threadId, body, attachments) =>
				update(threadId, (thread) => ({
					...thread,
					comments: [...thread.comments, written(body, attachments)],
				})),
			editComment: async (threadId, commentId, body) =>
				update(threadId, (thread) => ({
					...thread,
					comments: thread.comments.map((entry) =>
						entry.id === commentId ? { ...entry, body } : entry,
					),
				})),
			setResolved: async (threadId, resolved) =>
				update(threadId, (thread) => ({ ...thread, resolved })),
			deleteThread: async (threadId) =>
				setThreads((current) =>
					current.filter((thread) => thread.id !== threadId),
				),
			uploadImage: async (file) => ({ fileId: `story-file-${file.name}` }),
			...scene.store,
		};
	}, [threads, user, scene.isLoading, scene.store]);
}

function ScenePreset({
	scene,
	children,
}: {
	scene: CommentsScene;
	children: ReactNode;
}) {
	const { setPanelOpen, setActiveThreadId, setRects } = useComments();
	const applied = useRef(false);
	useEffect(() => {
		if (applied.current) return;
		applied.current = true;
		if (scene.rects) setRects(scene.rects);
		if (scene.panelOpen) setPanelOpen(true);
		if (scene.activeThreadId) setActiveThreadId(scene.activeThreadId);
	}, [scene, setPanelOpen, setActiveThreadId, setRects]);
	return children;
}

function CommentsSceneProvider({
	scene,
	children,
}: {
	scene: CommentsScene;
	children: ReactNode;
}) {
	const store = useMemoryStore(scene);
	return (
		<CommentProvider
			user={scene.user ?? PRIYA}
			store={store}
			pageOwnerId={
				scene.pageOwnerId === undefined ? PRIYA.id : scene.pageOwnerId
			}
			now={SCENE_NOW}
		>
			<ScenePreset scene={scene}>{children}</ScenePreset>
		</CommentProvider>
	);
}

/** Wraps a story in the comment provider, set up from `parameters.comments` (a `CommentsScene`). */
export const withComments: Decorator = (Story, context) => (
	<CommentsSceneProvider
		scene={(context.parameters.comments ?? {}) as CommentsScene}
	>
		<Story />
	</CommentsSceneProvider>
);
