import "../../packages/i18n/test-setup.ts";
import { mock } from "bun:test";
import { createElement, type ReactNode } from "react";

const element =
	(tag: "div" | "span") =>
	({ children }: { children?: ReactNode }) =>
		createElement(tag, null, children);

mock.module("react-native", () => ({
	AppState: {
		currentState: "active",
		addEventListener: () => ({ remove: () => {} }),
	},
	Dimensions: { get: () => ({ height: 0, width: 0 }) },
	Platform: { OS: "ios", select: () => undefined },
	Pressable: element("div"),
	Text: element("span"),
	View: element("div"),
}));
// Once loaded, a test's own mock.module replaces exports here and keeps the rest.
await import("react-native");
