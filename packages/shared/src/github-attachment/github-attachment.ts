const ATTACHMENT_URL_PATTERN =
	/^https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UPLOAD_BUCKET_PATTERN =
	/^github-production-user-asset-[0-9a-z]+\.s3\.amazonaws\.com$/;
const LOOKUP_TIMEOUT_MS = 10_000;

export function isGithubAttachmentUrl(url: string): boolean {
	return ATTACHMENT_URL_PATTERN.test(url);
}

function isGithubImageHost(candidate: string): boolean {
	if (!URL.canParse(candidate)) return false;
	const { protocol, hostname } = new URL(candidate);
	return (
		protocol === "https:" &&
		(hostname.endsWith(".githubusercontent.com") ||
			UPLOAD_BUCKET_PATTERN.test(hostname))
	);
}

interface SignOptions {
	/** The repository the attachment was posted in. */
	repoFullName?: string;
	fetch?: typeof fetch;
	timeoutMs?: number;
}

/**
 * On a private repository GitHub serves an attachment only to a signed-in
 * browser session, and answers anything else with 404. A signed copy loads
 * anywhere for five minutes. Null when the token can't see it.
 */
export async function signedGithubAttachmentUrl(
	url: string,
	token: string,
	{
		repoFullName,
		fetch: fetchImpl = fetch,
		timeoutMs = LOOKUP_TIMEOUT_MS,
	}: SignOptions = {},
): Promise<string | null> {
	if (!isGithubAttachmentUrl(url)) return null;
	return (
		(await redirectTarget(url, token, fetchImpl, timeoutMs)) ??
		(repoFullName
			? await renderedSource(url, token, repoFullName, fetchImpl, timeoutMs)
			: null)
	);
}

async function redirectTarget(
	url: string,
	token: string,
	fetchImpl: typeof fetch,
	timeoutMs: number,
): Promise<string | null> {
	const response = await fetchImpl(url, {
		method: "HEAD",
		redirect: "manual",
		headers: { Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(timeoutMs),
	});
	const location = response.headers.get("location");
	if (response.status < 300 || response.status >= 400 || !location) return null;
	return isGithubImageHost(location) ? location : null;
}

// github.com answers a GitHub App's token (a Paradev connection) and a
// fine-grained one with 404. The API signs for any token that reads the
// repository, in the HTML it renders.
async function renderedSource(
	url: string,
	token: string,
	repoFullName: string,
	fetchImpl: typeof fetch,
	timeoutMs: number,
): Promise<string | null> {
	const response = await fetchImpl("https://api.github.com/markdown", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			text: `![](${url})`,
			mode: "gfm",
			context: repoFullName,
		}),
		signal: AbortSignal.timeout(timeoutMs),
	});
	if (!response.ok) return null;
	const source = /<img[^>]*\ssrc="([^"]+)"/
		.exec(await response.text())?.[1]
		?.replaceAll("&amp;", "&");
	return source && isGithubImageHost(source) ? source : null;
}
