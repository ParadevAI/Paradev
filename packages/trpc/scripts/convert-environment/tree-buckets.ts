/** The buckets (first two path levels) whose entries, bytes or digest differ, at most five. */
export function bucketDiff(golden: string, copy: string): string {
	const parse = (text: string) =>
		new Map(
			text
				.split("\n")
				.filter(Boolean)
				.map((line) => [line.split("\t")[0], line.split("\t").slice(1)]),
		);
	const [g, c] = [parse(golden), parse(copy)];
	const differing = [...new Set([...g.keys(), ...c.keys()])]
		.filter((path) => g.get(path)?.join() !== c.get(path)?.join())
		.sort()
		.map(
			(path) =>
				`${path} (entries ${g.get(path)?.[0] ?? 0}->${c.get(path)?.[0] ?? 0}, bytes ${g.get(path)?.[1] ?? 0}->${c.get(path)?.[1] ?? 0})`,
		);
	const more = differing.length > 5 ? ` and ${differing.length - 5} more` : "";
	return differing.length
		? differing.slice(0, 5).join(", ") + more
		: "no bucket";
}
