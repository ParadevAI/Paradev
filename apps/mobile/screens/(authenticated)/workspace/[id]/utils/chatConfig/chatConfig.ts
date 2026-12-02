import type { SessionConfigOption } from "@superset/chat/protocol";
import { DEFAULT_ALIAS_MODEL_ID } from "@superset/shared/agent-models";

export interface ChatConfig {
	model: SessionConfigOption | undefined;
	effort: SessionConfigOption | undefined;
	fast: SessionConfigOption | undefined;
	others: SessionConfigOption[];
}

export interface PendingConfigValue {
	value: string;
	from: string | undefined;
}

function isToggleOption(option: SessionConfigOption): boolean {
	return (
		option.options.length === 2 &&
		option.options.some((entry) => entry.id === "on") &&
		option.options.some((entry) => entry.id === "off")
	);
}

export function splitChatConfig(
	configOptions: readonly SessionConfigOption[],
): ChatConfig {
	const model = configOptions.find(
		(option) => option.category === "model" && option.options.length > 0,
	);
	const settings = configOptions.filter(
		(option) =>
			option.category !== "model" &&
			option.category !== "mode" &&
			option.options.length > 0,
	);
	const effort = settings.find((option) => option.category === "thought_level");
	const fast = settings.find(
		(option) => option.id === "fast" && isToggleOption(option),
	);
	return {
		model,
		effort,
		fast,
		others: settings.filter((option) => option !== effort && option !== fast),
	};
}

export function currentConfigLabel(
	option: SessionConfigOption | undefined,
): string | undefined {
	const current = option?.options.find(
		(entry) => entry.id === option.currentValue,
	);
	return current?.id === DEFAULT_ALIAS_MODEL_ID && current.description
		? current.description
		: current?.label;
}

export function chatConfigChipLabel(
	config: ChatConfig,
	fastLabel: string,
): string | undefined {
	const model = currentConfigLabel(config.model) ?? config.model?.label;
	const effort = currentConfigLabel(config.effort);
	const parts = [
		model,
		effort === model ? undefined : effort,
		config.fast?.currentValue === "on" ? fastLabel : undefined,
	].filter((part): part is string => Boolean(part));
	return parts.length > 0 ? parts.join(" · ") : undefined;
}

export function withPendingConfig(
	configOptions: readonly SessionConfigOption[],
	pending: Readonly<Record<string, PendingConfigValue>>,
): SessionConfigOption[] {
	return configOptions.map((option) => {
		const next = pending[option.id];
		return next && next.from === option.currentValue
			? { ...option, currentValue: next.value }
			: option;
	});
}
