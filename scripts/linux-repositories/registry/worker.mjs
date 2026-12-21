const missing = () => new Response(null, { status: 404 });

export default {
	async fetch(request, env) {
		if (!["GET", "HEAD"].includes(request.method))
			return new Response(null, {
				status: 405,
				headers: { Allow: "GET, HEAD" },
			});
		const match = new URL(request.url).pathname.match(
			/^\/(stable|canary)\/(.+)$/,
		);
		if (!match) return missing();
		const [, channel, encoded] = match;
		let path;
		try {
			path = decodeURIComponent(encoded);
		} catch {
			return missing();
		}
		if (!/^[a-zA-Z0-9._~+/-]+$/.test(path) || path.includes(".."))
			return missing();
		const bucket = channel === "stable" ? env.STABLE : env.CANARY;
		const pointer = await bucket.get(`${channel}/current.json`);
		if (!pointer) return missing();
		const active = await pointer.json();
		const probe = request.headers.get("X-Paradev-Candidate");
		if (probe && probe !== active.candidate?.generation) return missing();
		const { generation, indexes, files, flake, disabled } = probe
			? active.candidate
			: active;
		if (disabled) return missing();
		const index = Object.hasOwn(indexes, path);
		const rolling =
			path === "paradev-flake.tar.gz" || path === "paradev-flake.tar.gz.sig";
		if (rolling) path = path.replace("paradev-flake.tar.gz", flake);
		let snapshot = generation;
		if (!index && !Object.hasOwn(files, path)) {
			const published = await bucket.get(`${channel}/published/${path}`);
			if (!published) return missing();
			snapshot = (await published.text()).trim();
		}
		if (!/^[a-zA-Z0-9-]+$/.test(snapshot)) return missing();
		const key = `${channel}/snapshots/${snapshot}/${path}`;
		const head = request.method === "HEAD";
		const range =
			!head &&
			!request.headers.has("If-Range") &&
			request.headers.get("Range")?.match(/^bytes=(\d*)-(\d*)$/);
		let file;
		try {
			file = head
				? await bucket.head(key)
				: await bucket.get(key, range ? { range: request.headers } : {});
		} catch (error) {
			if (error instanceof Error && error.message.endsWith("(10039)"))
				return new Response(null, { status: 416 });
			throw error;
		}
		if (!file) return missing();
		const headers = new Headers({
			"Content-Type": "application/octet-stream",
			"X-Content-Type-Options": "nosniff",
			"Content-Length": String(file.size),
			"Accept-Ranges": "bytes",
			ETag: file.httpEtag,
			"Cache-Control":
				probe || index || rolling
					? "no-store"
					: "public, max-age=31536000, immutable",
		});
		const partial = range && file.range;
		if (partial) {
			if (
				Number(range[1]) >= file.size ||
				(!range[1] && !Number(range[2])) ||
				(range[1] && range[2] && Number(range[1]) > Number(range[2]))
			) {
				return new Response(null, {
					status: 416,
					headers: { "Content-Range": `bytes */${file.size}` },
				});
			}
			const { offset, length } = file.range;
			headers.set(
				"Content-Range",
				`bytes ${offset}-${offset + length - 1}/${file.size}`,
			);
			headers.set("Content-Length", String(length));
		}
		return new Response(head ? null : file.body, {
			status: partial ? 206 : 200,
			headers,
		});
	},
};
