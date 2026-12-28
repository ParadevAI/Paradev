import { isToggleOption } from "@superset/chat/core";
import type { SessionConfigOption } from "@superset/chat/protocol";

export function thinkingOption(
	options: readonly SessionConfigOption[],
): SessionConfigOption | undefined {
	return options.find(
		(option) => option.id === "thinking" && isToggleOption(option),
	);
}
