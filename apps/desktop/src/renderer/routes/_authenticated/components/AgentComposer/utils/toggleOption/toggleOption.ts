import type { SessionConfigOption } from "@superset/chat/protocol";

export function isToggleOption(option: SessionConfigOption): boolean {
	return (
		option.options.length === 2 &&
		option.options.some((entry) => entry.id === "on") &&
		option.options.some((entry) => entry.id === "off")
	);
}

function toggleOptionWithId(
	options: readonly SessionConfigOption[],
	id: string,
): SessionConfigOption | undefined {
	return options.find((option) => option.id === id && isToggleOption(option));
}

export function fastOption(
	options: readonly SessionConfigOption[],
): SessionConfigOption | undefined {
	return toggleOptionWithId(options, "fast");
}

export function thinkingOption(
	options: readonly SessionConfigOption[],
): SessionConfigOption | undefined {
	return toggleOptionWithId(options, "thinking");
}
