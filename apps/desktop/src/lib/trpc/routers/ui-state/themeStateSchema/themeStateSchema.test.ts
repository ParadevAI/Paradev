import { describe, expect, it } from "bun:test";
import { darkTheme } from "@superset/shared/themes";
import { themeStateSchema } from "./themeStateSchema";

describe("themeStateSchema", () => {
	it("keeps the optional theme tokens when a custom theme is saved", () => {
		const optional = {
			warning: "#111111",
			warningForeground: "#222222",
			success: "#333333",
			radius: "4px",
		};
		const state = themeStateSchema.parse({
			activeThemeId: "square",
			customThemes: [
				{ ...darkTheme, id: "square", ui: { ...darkTheme.ui, ...optional } },
			],
		});
		expect(state.customThemes[0]?.ui).toMatchObject(optional);
	});
});
