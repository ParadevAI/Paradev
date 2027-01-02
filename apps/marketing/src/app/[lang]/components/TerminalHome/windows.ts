import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const WINDOW_IDS = [
	"loop",
	"commands",
	"keys",
	"daemon",
	"hosts",
	"agents",
	"people",
	"faq",
	"install",
] as const;

export type WindowId = (typeof WINDOW_IDS)[number];

export const WINDOW_NAMES: Record<WindowId, MessageDescriptor> = {
	loop: msg({
		message: "loop",
		context: "homepage section name in a terminal status bar",
	}),
	commands: msg({
		message: "commands",
		context: "homepage section name in a terminal status bar",
	}),
	keys: msg({
		message: "keys",
		context: "homepage section name in a terminal status bar",
	}),
	daemon: msg({
		message: "daemon",
		context: "homepage section name in a terminal status bar",
	}),
	hosts: msg({
		message: "hosts",
		context: "homepage section name in a terminal status bar",
	}),
	agents: msg({
		message: "agents",
		context: "homepage section name in a terminal status bar",
	}),
	people: msg({
		message: "people",
		context: "homepage section name in a terminal status bar",
	}),
	faq: msg({
		message: "faq",
		context: "homepage section name in a terminal status bar",
	}),
	install: msg({
		message: "install",
		context: "homepage section name in a terminal status bar",
	}),
};
