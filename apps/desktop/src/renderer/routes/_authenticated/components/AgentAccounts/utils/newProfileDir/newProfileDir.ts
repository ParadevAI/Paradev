import type { UsageLogins } from "../../hooks/useHostUsageLogins";
import type { ManagedAgent } from "../visibleQuotaAgents";

/** The first `~/.<agent>-N` dir that holds no login, as an absolute path. */
export function newProfileDir(agent: ManagedAgent, logins: UsageLogins) {
	const taken = new Set(
		agent === "claude"
			? logins.claude.map((login) => login.configDir)
			: logins.codex.map((login) => login.home),
	);
	for (let index = 2; ; index++) {
		const dir = `${logins.homeDir}/.${agent}-${index}`;
		if (!taken.has(dir)) return dir;
	}
}
