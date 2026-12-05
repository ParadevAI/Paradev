import { CLIError } from "@superset/cli-framework";
import {
	CONFIG_NAME_PATTERN,
	type ProjectConfig,
	parseProjectConfig,
	toTomlText,
} from "@superset/shared/project-config";
import type { ApiClient } from "../../../lib/api-client";
import { resolveEnvironment } from "../../../lib/environments";

type Table = Record<string, unknown>;

function isTable(value: unknown): value is Table {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function storedConfig(text: string | null): ProjectConfig {
	if (!text) return {};
	const parsed = parseProjectConfig(text);
	if (!parsed.ok) throw new CLIError("The stored config is not valid");
	return parsed.config;
}

function keyPath(key: string): string[] {
	const path = key.split(".");
	if (!path.every((part) => CONFIG_NAME_PATTERN.test(part))) {
		throw new CLIError(`${key} is not a config key`);
	}
	return path;
}

export function keyValue(config: ProjectConfig, key: string): unknown {
	return keyPath(key).reduce<unknown>(
		(value, part) => (isTable(value) ? value[part] : undefined),
		config,
	);
}

function withPath(table: Table, path: string[], value: unknown): Table {
	const [part = "", ...rest] = path;
	const child =
		rest.length === 0
			? value
			: withPath(isTable(table[part]) ? table[part] : {}, rest, value);
	const next = { ...table };
	if (child === undefined || (isTable(child) && !Object.keys(child).length)) {
		delete next[part];
	} else {
		next[part] = child;
	}
	return next;
}

export function withKey(
	config: ProjectConfig,
	key: string,
	values: unknown[],
): string | null {
	let firstError: string | undefined;
	for (const value of values) {
		const next = withPath(config, keyPath(key), value);
		if (!Object.keys(next).length) return null;
		const text = toTomlText(next as ProjectConfig);
		const parsed = parseProjectConfig(text);
		if (parsed.ok) return text;
		firstError ??= parsed.errors.map((error) => error.message).join("; ");
	}
	throw new CLIError(`Cannot change ${key}: ${firstError}`);
}

export async function changeKey({
	api,
	organizationId,
	environment: requested,
	key,
	values,
}: {
	api: ApiClient;
	organizationId: string;
	environment: string;
	key: string;
	values: unknown[];
}) {
	const environment = await resolveEnvironment(api, organizationId, requested);
	const base = storedConfig(environment.config);
	if (values[0] === undefined && keyValue(base, key) === undefined) {
		throw new CLIError(`${key} is not set on ${environment.name}`);
	}
	const config = withKey(base, key, values);
	const updated = await api.environment.update.mutate({
		id: environment.id,
		config,
		expectedConfig: environment.config,
	});
	const rebuild = `paradev environments rebuild ${environment.id}`;
	return {
		data: updated,
		message:
			config === null
				? `Cleared ${environment.name}'s config; the cloud reads the primary repository's .paradev/config.toml again. Run ${rebuild} to build from it`
				: `Changed ${key} on ${environment.name}; run ${rebuild} to build it with this config`,
	};
}
