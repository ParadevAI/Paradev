export function repositoryIdentity(remote: string): string | null {
	const value = remote.trim();
	const scp = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(value);
	let host: string;
	let path: string;
	if (scp?.[1] && scp[2] && !value.includes("://")) {
		if (scp[1].length === 1 && /^[\\/]/.test(scp[2])) return null;
		host = scp[1].toLowerCase();
		path = scp[2];
	} else {
		try {
			const url = new URL(value);
			if (!["https:", "http:", "ssh:", "git:"].includes(url.protocol))
				return null;
			host = (
				url.protocol === "ssh:" && url.port === "22" ? url.hostname : url.host
			).toLowerCase();
			path = url.pathname;
		} catch {
			return null;
		}
	}
	path = path.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "");
	if (!host || !path) return null;
	return `${host}/${host === "github.com" ? path.toLowerCase() : path}`;
}
