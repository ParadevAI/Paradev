const RELEASE_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** A version read from a vendor's server becomes a path, so nothing else is allowed. */
export function isReleaseVersion(value: unknown): value is string {
	return typeof value === "string" && RELEASE_VERSION.test(value);
}
