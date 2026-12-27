import type { PageManifestVersion } from "@superset/shared/usercontent";

type ManifestVersions = Record<string, PageManifestVersion>;

export function firstUnlistedVersion(
	versions: readonly number[],
	listed: ManifestVersions,
): number | null {
	return versions.find((version) => !listed[String(version)]) ?? null;
}

export function mergeManifestVersions({
	versions,
	listed,
	loaded,
}: {
	versions: readonly number[];
	listed: ManifestVersions;
	loaded: ManifestVersions;
}): ManifestVersions {
	return Object.fromEntries(
		versions.flatMap((version) => {
			const entry = loaded[String(version)] ?? listed[String(version)];
			return entry ? [[String(version), entry]] : [];
		}),
	);
}
