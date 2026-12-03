import type { Terminal } from "@xterm/xterm";

/** The text the terminal shows, with soft-wrapped rows joined back into one line. */
export function readTerminalScreen(terminal: Pick<Terminal, "buffer">): string {
	const buffer = terminal.buffer.active;
	const lines: string[] = [];
	for (let i = 0; i < buffer.length; i++) {
		const line = buffer.getLine(i);
		if (!line) continue;
		const text = line.translateToString(true);
		if (line.isWrapped && lines.length > 0) {
			lines[lines.length - 1] += text;
		} else {
			lines.push(text);
		}
	}
	return lines.join("\n");
}
