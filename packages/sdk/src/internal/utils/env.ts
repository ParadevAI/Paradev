// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

/**
 * Read an environment variable.
 *
 * Trims beginning and trailing whitespace.
 *
 * Will return undefined if the environment variable doesn't exist or cannot be accessed.
 */
export const readEnv = (env: string): string | undefined => {
	if (typeof (globalThis as any).process !== "undefined") {
		return (globalThis as any).process.env?.[env]?.trim() || undefined;
	}
	if (typeof (globalThis as any).Deno !== "undefined") {
		return (globalThis as any).Deno.env?.get?.(env)?.trim() || undefined;
	}
	return undefined;
};

export const findParadevEnv = (
	name: string,
): { name: string; value: string } | undefined => {
	for (const prefix of ["PARADEV_", "SUPERSET_"]) {
		const value = readEnv(`${prefix}${name}`);
		if (value !== undefined) return { name: `${prefix}${name}`, value };
	}
	return undefined;
};

export const readParadevEnv = (name: string): string | undefined =>
	findParadevEnv(name)?.value;
