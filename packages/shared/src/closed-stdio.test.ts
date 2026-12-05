import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { ignoreClosedStdio } from "./closed-stdio";

function errnoError(code: string): NodeJS.ErrnoException {
	return Object.assign(new Error(`write ${code}`), { code });
}

describe("ignoreClosedStdio", () => {
	test("does not swallow a stdio error other than a closed reader", () => {
		const stream = new EventEmitter();
		ignoreClosedStdio([stream]);
		for (const code of ["EBADF", "EAGAIN", "ENOSPC"]) {
			expect(() => stream.emit("error", errnoError(code))).toThrow(
				`write ${code}`,
			);
		}
		expect(() => stream.emit("error", new Error("boom"))).toThrow("boom");
	});

	test("drops EPIPE and EIO from a stream whose reader is gone", () => {
		const stream = new EventEmitter();
		ignoreClosedStdio([stream]);
		expect(() => stream.emit("error", errnoError("EPIPE"))).not.toThrow();
		expect(() => stream.emit("error", errnoError("EIO"))).not.toThrow();
	});
});
