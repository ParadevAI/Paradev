import type { UsageAccountStatus, UsageQuotaWindow } from "./types";

const MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const OAUTH_BETA_HEADER = "oauth-2025-04-20";
/** Model-scoped claims only come back for a request to that model, and
 * Fable and Opus accept a subscription token only from Claude Code. */
const PROBES = [
	{
		model: "claude-fable-5-1",
		system: "You are Claude Code, Anthropic's official CLI for Claude.",
	},
	{ model: "claude-haiku-4-5" },
];
const FETCH_TIMEOUT_MS = 10_000;
const MIN_INTERVAL_MS = 15 * 60_000;
const HEADER_PREFIX = "anthropic-ratelimit-unified-";

const WINDOWS: Array<{ claim: string; id: string; label: string }> = [
	{ claim: "5h", id: "five_hour", label: "Session (5h)" },
	{ claim: "7d", id: "seven_day", label: "Weekly" },
	{ claim: "7d_sonnet", id: "seven_day_sonnet", label: "Weekly · Sonnet" },
	{ claim: "7d_oi", id: "weekly_scoped:Fable", label: "Weekly · Fable" },
	{ claim: "7d_opus", id: "weekly_scoped:Opus", label: "Weekly · Opus" },
];

export interface ClaudeTokenQuota {
	status: UsageAccountStatus;
	statusDetail: string | null;
	windows: UsageQuotaWindow[];
}

export function parseUnifiedRateLimitHeaders(
	headers: Headers,
): UsageQuotaWindow[] {
	const windows: UsageQuotaWindow[] = [];
	for (const { claim, id, label } of WINDOWS) {
		const utilization = Number.parseFloat(
			headers.get(`${HEADER_PREFIX}${claim}-utilization`) ?? "",
		);
		if (!Number.isFinite(utilization)) continue;
		const reset = Number.parseInt(
			headers.get(`${HEADER_PREFIX}${claim}-reset`) ?? "",
			10,
		);
		windows.push({
			id,
			label,
			usedPercent: Math.max(0, Math.round(utilization * 100)),
			resetsAt: Number.isFinite(reset) ? new Date(reset * 1000) : null,
		});
	}
	return windows;
}

async function sendProbe(
	token: string,
	probe: (typeof PROBES)[number],
): Promise<Response> {
	return fetch(MESSAGES_URL, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			"anthropic-version": "2023-06-01",
			"anthropic-beta": OAUTH_BETA_HEADER,
			"content-type": "application/json",
		},
		body: JSON.stringify({
			...probe,
			max_tokens: 1,
			messages: [{ role: "user", content: "." }],
		}),
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
	});
}

/** A setup-token cannot read the usage endpoint, so the quota comes from the
 * rate-limit headers of a one-token request. */
async function probeClaudeTokenQuota(token: string): Promise<ClaudeTokenQuota> {
	let lastStatus = 0;
	try {
		for (const probe of PROBES) {
			const response = await sendProbe(token, probe);
			if (response.status === 401) {
				return {
					status: "token_expired",
					statusDetail: "Token revoked or expired — add the account again.",
					windows: [],
				};
			}
			const windows = parseUnifiedRateLimitHeaders(response.headers);
			if (windows.length > 0)
				return { status: "ok", statusDetail: null, windows };
			lastStatus = response.status;
		}
		return {
			status: "unavailable",
			statusDetail: `Messages endpoint returned ${lastStatus}.`,
			windows: [],
		};
	} catch (error) {
		return {
			status: "unavailable",
			statusDetail:
				error instanceof Error ? error.message : "Failed to fetch usage.",
			windows: [],
		};
	}
}

type Probe = (token: string) => Promise<ClaudeTokenQuota>;

export function createClaudeTokenQuotaReader(
	probe: Probe = probeClaudeTokenQuota,
	minIntervalMs = MIN_INTERVAL_MS,
) {
	const results = new Map<
		string,
		{ token: string; at: number; quota: Promise<ClaudeTokenQuota> }
	>();

	/** Each probe spends one output token, so a profile is probed at most once
	 * per interval unless its token changes or the user asks to refresh. */
	return function readClaudeTokenQuota(
		configDir: string,
		token: string,
		{ forceRefresh = false, now = Date.now() } = {},
	): Promise<ClaudeTokenQuota> {
		const last = results.get(configDir);
		if (
			!forceRefresh &&
			last &&
			last.token === token &&
			now - last.at < minIntervalMs
		) {
			return last.quota;
		}
		const quota = probe(token);
		results.set(configDir, { token, at: now, quota });
		return quota;
	};
}

export const readClaudeTokenQuota = createClaudeTokenQuotaReader();
