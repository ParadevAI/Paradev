import { randomUUID } from "node:crypto";

const HANDOFF_TIMEOUT_MS = 15 * 60_000;

export class TerminalLeases {
	private readonly pending = new Map<
		string,
		{ id: string; timer: ReturnType<typeof setTimeout> }
	>();
	constructor(private readonly timeoutMs = HANDOFF_TIMEOUT_MS) {}
	hold(terminalId: string, resume: () => void) {
		this.release(terminalId);
		const id = randomUUID();
		const timer = setTimeout(() => {
			if (this.take(terminalId, id)) resume();
		}, this.timeoutMs);
		timer.unref();
		this.pending.set(terminalId, { id, timer });
		return id;
	}
	take(terminalId: string, id: string) {
		if (this.pending.get(terminalId)?.id !== id) return false;
		this.release(terminalId);
		return true;
	}
	release(terminalId: string) {
		const lease = this.pending.get(terminalId);
		if (!lease) return;
		clearTimeout(lease.timer);
		this.pending.delete(terminalId);
	}
}
