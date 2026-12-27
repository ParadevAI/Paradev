import { expect, test } from "bun:test";
import {
	missingPermissionMarker,
	readMissingPermission,
} from "./missing-permission";

test("a marker can be read however long or odd the scopes are", () => {
	const long = Array.from(
		{ length: 5 },
		(_, index) => `s${index}:${"x".repeat(600)}`,
	);
	const read = (scopes: string[]) =>
		readMissingPermission(
			missingPermissionMarker({
				connectionId: "c1",
				grantedAt: 7,
				failedAt: 9,
				scopes,
			}),
		);

	expect(read(long)).toEqual({
		connectionId: "c1",
		grantedAt: 7,
		failedAt: 9,
		scopes: long.slice(0, 3),
	});
	expect(
		read(["x".repeat(3_000), "not a scope]", "plans:write"])?.scopes,
	).toEqual(["plans:write"]);
});
