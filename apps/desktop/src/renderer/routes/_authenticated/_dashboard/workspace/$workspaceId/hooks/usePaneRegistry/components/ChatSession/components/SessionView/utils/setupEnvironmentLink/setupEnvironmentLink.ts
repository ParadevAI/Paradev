const SETUP_SKILL = "paradev:environment";
const URL_PATTERN = /https?:\/\/[^\s)>\]]+/g;
const SENTENCE_END = ".,;:!?";
const ENVIRONMENT_PATH = /^\/environments\/([^/]+)\/?$/;

function withoutSentenceEnd(link: string): string {
	let end = link.length;
	while (end > 0 && SENTENCE_END.includes(link.charAt(end - 1))) end--;
	return link.slice(0, end);
}

function decodeEnvironmentId(segment: string): string | null {
	try {
		return decodeURIComponent(segment);
	} catch {
		return null;
	}
}

/**
 * The environment a setup session works on: the one its first message links
 * when that message runs the setup skill, which is how Get started opens the
 * session.
 */
export function setupEnvironmentId(
	firstUserMessage: string | null,
	webUrl: string,
): string | null {
	if (!firstUserMessage?.includes(SETUP_SKILL)) return null;
	const origin = new URL(webUrl).origin;
	for (const [found] of firstUserMessage.matchAll(URL_PATTERN)) {
		const href = withoutSentenceEnd(found);
		const url = URL.canParse(href) ? new URL(href) : null;
		const match =
			url?.origin === origin ? ENVIRONMENT_PATH.exec(url.pathname) : null;
		if (!match?.[1]) continue;
		const environmentId = decodeEnvironmentId(match[1]);
		if (environmentId) return environmentId;
	}
	return null;
}
