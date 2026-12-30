import {
	type ChatRequest,
	chatRequestLines,
	requestQuestions,
	shellArg,
} from "@superset/shared/chat-session-text";

export interface RequestTarget {
	workspaceId: string;
	sessionId: string;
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
	const { options } = request;
	const offers = (kind: string) =>
		options.length === 0 || options.some((option) => option.kind === kind);
	const allow = offers("allow_once");
	const decline = offers("reject_once");
	return [
		...(allow ? [`${command} --allow`] : []),
		...(options.length > 2 || !allow || !decline
			? [`${command} --option OPTION_ID`]
			: []),
		...(decline
			? [
					`${command} --decline${request.kind === "permission" ? ' --message "WHY"' : ""}`,
				]
			: []),
	];
}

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
