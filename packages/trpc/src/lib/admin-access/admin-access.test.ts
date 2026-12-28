import { expect, test } from "bun:test";
import { COMPANY } from "@superset/shared/constants";

import { hasAdminAccess } from "./admin-access";

const listed = async () => true;
const unlisted = async () => false;

test("hasAdminAccess needs a verified company email and a staff row outside local development", async () => {
	const staff = {
		id: "staff",
		email: `kiet${COMPANY.EMAIL_DOMAIN}`,
		emailVerified: true,
	};
	const unverified = {
		id: "unverified",
		email: `anyone${COMPANY.EMAIL_DOMAIN}`,
		emailVerified: false,
	};
	expect(await hasAdminAccess(staff, "production", listed)).toBe(true);
	expect(await hasAdminAccess(staff, "production", unlisted)).toBe(false);
	expect(await hasAdminAccess(unverified, "production", listed)).toBe(false);
	expect(await hasAdminAccess(unverified, "development", unlisted)).toBe(true);
	expect(
		await hasAdminAccess(
			{
				id: "lookalike",
				email: `x${COMPANY.EMAIL_DOMAIN}.evil.com`,
				emailVerified: true,
			},
			"production",
			listed,
		),
	).toBe(false);
});

test("hasAdminAccess keeps @superset.sh staff after the root domain changes", () => {
	const script = `
		const { hasAdminAccess } = await import("./admin-access.ts");
		const listed = async () => true;
		const user = (email) => ({ id: "user", email, emailVerified: true });
		console.log(JSON.stringify([
			await hasAdminAccess(user("kiet@superset.sh"), "production", listed),
			await hasAdminAccess(user("kiet@example.org"), "production", listed),
			await hasAdminAccess(user("kiet@other.com"), "production", listed),
		]));
	`;
	const result = Bun.spawnSync(["bun", "-e", script], {
		cwd: import.meta.dir,
		env: { ...process.env, NEXT_PUBLIC_ROOT_DOMAIN: "example.org" },
	});
	if (result.exitCode !== 0) throw new Error(result.stderr.toString());
	expect(JSON.parse(result.stdout.toString())).toEqual([true, true, false]);
});
