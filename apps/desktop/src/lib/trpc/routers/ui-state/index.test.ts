import { expect, test } from "bun:test";
import { lightTheme } from "@superset/shared/themes";
import { themeStateSchema } from ".";

test("a saved custom theme keeps every color it sets", () => {
	const theme = { ...lightTheme, id: "copy" };

	const saved = themeStateSchema.parse({
		activeThemeId: theme.id,
		customThemes: [theme],
	});

	expect(saved.customThemes).toEqual([theme]);
});
