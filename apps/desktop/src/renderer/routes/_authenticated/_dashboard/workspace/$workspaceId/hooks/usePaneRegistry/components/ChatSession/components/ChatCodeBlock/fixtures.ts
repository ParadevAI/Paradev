export const TS_SNIPPET = `export function nextDelay(attempt: number, jitter: number): number {
	const base = Math.min(30_000, 500 * 2 ** attempt);
	return Math.round(base * (0.5 + jitter / 2));
}`;

export const LONG_LINE = `const message = "The relay closed the socket before the host answered, so the desktop app schedules a reconnect with the same delay as the last attempt and the backoff never grows past the first step";`;

export const LONG_PATH =
	"packages/host-service/src/terminal/session/reconnect/strategies/exponentialBackoffWithJitterAndCeiling.ts";

export const UNBROKEN_WORD = `sk_live_${"0123456789abcdef".repeat(12)}`;

export const ONE_FILE_PATCH = `diff --git a/src/relay/reconnect.ts b/src/relay/reconnect.ts
--- a/src/relay/reconnect.ts
+++ b/src/relay/reconnect.ts
@@ -1,4 +1,5 @@
 export function scheduleReconnect(state: State) {
-	state.attempt = 0;
+	state.attempt += 1;
+	state.delay = nextDelay(state.attempt, Math.random());
 	return state;
 }
`;

export const TWO_FILE_PATCH = `${ONE_FILE_PATCH}diff --git a/src/relay/index.ts b/src/relay/index.ts
--- a/src/relay/index.ts
+++ b/src/relay/index.ts
@@ -1,2 +1,3 @@
 export { scheduleReconnect } from "./reconnect";
+export { nextDelay } from "./delay";
`;

export const NOT_A_PATCH = `- removed the legacy close code
+ added jitter to the delay`;

export const MERMAID_FLOW = `flowchart TD
  Prompt[User prompt] --> Plan{Plan mode?}
  Plan -- yes --> Draft[Draft a plan]
  Plan -- no --> Edit[Edit files]
  Draft --> Edit
  Edit --> Test[Run bun test]`;

export const MERMAID_BROKEN = `flowchart TD
  Prompt[User prompt] -->> -->`;

export const HTML_PAGE = `<style>body{font:14px system-ui;margin:16px}h1{font-size:18px}</style>
<h1>Deploy status</h1>
<p>api healthy, relay healthy, host-service degraded</p>`;

export const MANY_LINES = Array.from(
	{ length: 60 },
	(_, index) => `console.log("step ${index + 1} of 60");`,
).join("\n");

export function fence(info: string, body: string): string {
	return `\`\`\`${info}\n${body}\n\`\`\`\n`;
}
