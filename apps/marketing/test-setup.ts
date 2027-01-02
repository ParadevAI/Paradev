import { mock } from "bun:test";

// The marketing env validates every deploy variable at import; tests set none.
process.env.SKIP_ENV_VALIDATION ??= "1";
process.env.NEXT_PUBLIC_WEB_URL ??= "https://app.example.test";

// Compile-time only, like the core macro that packages/i18n/test-setup.ts shims.
mock.module("@lingui/react/macro", () => ({
	Trans: ({ children }: { children?: unknown }) => children,
	useLingui: () => ({
		t: ({ message }: { message: string }) => message,
	}),
}));
