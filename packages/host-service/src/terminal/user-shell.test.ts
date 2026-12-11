import { describe, expect, it } from "bun:test";
import { agentLaunchQuoting } from "./user-shell";

describe("agentLaunchQuoting", () => {
	it("writes a Windows launch for PowerShell and every other for the shell", () => {
		expect(agentLaunchQuoting("win32")).toBe("powershell");
		expect(agentLaunchQuoting("darwin")).toBe("posix");
		expect(agentLaunchQuoting("linux")).toBe("posix");
	});
});
