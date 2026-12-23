export const THREAD_STATES = [
	"needs-you",
	"running",
	"waiting",
	"done",
] as const;

/** `needs-you`: a question in it waits for a person. `waiting`: its next turn is queued. */
export type ThreadState = (typeof THREAD_STATES)[number];

/** A thread of the chat, as a Dev in the main conversation sees it. */
export interface DevThread {
	id: string;
	title: string;
	state: ThreadState;
	/** A task, a trigger or who started it. */
	about: string;
	lastActiveAt: string;
	/** Its address, for a link in a message. */
	link: string;
}

export interface ThreadsQuery {
	status?: ThreadState;
	limit?: number;
	offset?: number;
}

export interface ThreadList {
	threads: DevThread[];
	total: number;
	nextOffset: number | null;
}

export interface ThreadQuestion {
	title: string;
	/** Each question of a form, or the one asked. */
	parts: { title: string; options: string[] }[];
	/** The person it is for; null is anyone. */
	for: string | null;
}

export interface ThreadMessages {
	thread: DevThread;
	/** The latest messages, oldest first. */
	messages: { id: string; author: string; text: string; at: string }[];
	/** The questions a person has not answered yet. */
	questions: ThreadQuestion[];
}

export interface SentToThread {
	thread: DevThread;
	/** The Dev that acts on the message: "you" or its name. Null when none answers there without a mention. */
	actedOnBy: string | null;
	/** The questions the message answers: their cards are closed. */
	closedQuestions: string[];
}

export interface StoppedThread {
	thread: DevThread;
	runningTurns: number;
	waitingTurns: number;
	/** The commands, monitors and helpers that ended, as the Dev described them. */
	background: string[];
	closedQuestions: string[];
	/** The other Devs that still work there. */
	othersAtWork: string[];
	/** The thread's task, whose status stays as it was. */
	taskId: string | null;
}
