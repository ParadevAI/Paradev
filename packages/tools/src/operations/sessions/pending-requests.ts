import {
	type ChatRequest,
	chatRequestLines,
	requestQuestions,
} from "@superset/shared/chat-session-text";

const SAFE_ARG = /^[\w@%+=:,./-]+$/;

function shellArg(value: string): string {
	return SAFE_ARG.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

export interface RequestTarget {
	workspaceId: string;
	sessionId: string;
	/** The host flags the caller used, so the printed command reaches the same host. */
	host?: string;
	local?: boolean;
}

function respondCommands(
	request: ChatRequest,
	{ workspaceId, sessionId, host, local }: RequestTarget,
): string[] {
	const command = [
		"paradev sessions respond",
		...(local ? ["--local"] : host ? [`--host ${shellArg(host)}`] : []),
		`--workspace ${shellArg(workspaceId)}`,
		`--session ${shellArg(sessionId)}`,
		`--request ${shellArg(request.id)}`,
	].join(" ");
	const questions = requestQuestions(request.fields);
	if (request.kind === "question")
		return questions.length > 1
			? [
					`${command} ${questions.map(({ id }) => `--field ${shellArg(`${id}=ANSWER`)}`).join(" ")}`,
				]
			: [`${command} --answer "LABEL OR TEXT"`];
	return [
		`${command} --allow`,
		...(request.options.length > 2 ? [`${command} --option OPTION_ID`] : []),
		`${command} --decline${request.kind === "permission" ? ' --message "WHY"' : ""}`,
	];
}

/** Each request in full, ending with the commands that answer it. */
export function pendingRequestsText(
	requests: readonly ChatRequest[] | undefined,
	target: RequestTarget,
): string {
	return (requests ?? [])
		.map((request) =>
			[
				...chatRequestLines(request),
				...(request.kind === "sign_in"
					? ["  Open the link and sign in first."]
					: []),
				"  Answer with:",
				...respondCommands(request, target).map((line) => `    ${line}`),
			].join("\n"),
		)
		.join("\n\n");
}

export function withPendingRequests(
	text: string | undefined,
	requests: readonly ChatRequest[] | undefined,
	target: RequestTarget,
): string {
	return [text, pendingRequestsText(requests, target)]
		.filter(Boolean)
		.join("\n\n");
}
