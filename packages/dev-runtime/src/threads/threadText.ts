import type {
	DevThread,
	SentToThread,
	StoppedThread,
	ThreadList,
	ThreadMessages,
	ThreadQuestion,
} from "./types.ts";

const shortId = (id: string) => id.slice(0, 8);
const when = (at: string) => `${at.slice(0, 16).replace("T", " ")} UTC`;
const counted = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;
const quoted = (texts: string[]) => texts.map((text) => `"${text}"`).join(", ");

export const threadText = (thread: DevThread): string =>
	[
		`${shortId(thread.id)}  ${thread.title} (${thread.state}, ${thread.about}, last active ${when(thread.lastActiveAt)})`,
		`  ${thread.link}`,
	].join("\n");

export function threadsText({
	threads,
	total,
	nextOffset,
}: ThreadList): string {
	if (total === 0) return "No threads.";
	return [
		...threads.map(threadText),
		...(nextOffset === null
			? []
			: [`${total} in all. More: offset ${nextOffset}`]),
	].join("\n");
}

const questionText = (question: ThreadQuestion) =>
	[
		`Waits for ${question.for ?? "anyone"}: ${question.title}`,
		...question.parts.flatMap(({ title, options }) =>
			options.length
				? [
						`  ${question.parts.length > 1 ? `${title}: ` : ""}${options.join(" | ")}`,
					]
				: [],
		),
	].join("\n");

export function threadMessagesText({
	thread,
	messages,
	questions,
}: ThreadMessages): string {
	return [
		threadText(thread),
		"",
		...(messages.length
			? messages.map(
					(message) =>
						`${when(message.at)} ${message.author} #${shortId(message.id)}: ${message.text}`,
				)
			: ["No messages."]),
		...(questions.length ? ["", ...questions.map(questionText)] : []),
	].join("\n");
}

const closed = (questions: string[]) =>
	questions.length ? [`Closed its question: ${quoted(questions)}.`] : [];

export const sentText = (did: string, sent: SentToThread): string =>
	[
		`${did} ${threadText(sent.thread)}`,
		...closed(sent.closedQuestions),
		sent.actedOnBy === null
			? "Nobody acts on it: no Dev answers in this thread without a mention."
			: sent.actedOnBy === "you"
				? "You act on it there, in a turn of its own. Don't do the work here too."
				: `${sent.actedOnBy} acts on it there.`,
	].join("\n");

export function stoppedText(stopped: StoppedThread): string {
	const { runningTurns, waitingTurns, background, closedQuestions } = stopped;
	const ended = [
		...(runningTurns
			? [counted(runningTurns, "running turn", "running turns")]
			: []),
		...(waitingTurns
			? [counted(waitingTurns, "waiting turn", "waiting turns")]
			: []),
		...(background.length ? [`background work (${quoted(background)})`] : []),
	];
	const nothing = ended.length === 0 && closedQuestions.length === 0;
	return [
		ended.length
			? `Stopped in ${threadText(stopped.thread)}\nWhat ended: ${ended.join(", ")}.`
			: `${nothing ? "Nothing of yours ran or waited in" : "No work of yours ran in"} ${threadText(stopped.thread)}`,
		...closed(closedQuestions),
		...(stopped.othersAtWork.length
			? [
					`Still at work there: ${stopped.othersAtWork.join(", ")}. You can stop only your own work.`,
				]
			: []),
		...(stopped.taskId && !nothing
			? [
					`Its task keeps its status. To put it back: dev task update ${stopped.taskId} --status todo`,
				]
			: []),
	].join("\n");
}
