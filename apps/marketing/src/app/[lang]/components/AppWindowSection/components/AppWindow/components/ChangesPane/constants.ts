import type { DiffLine } from "@/app/[lang]/components/DiffLines";

interface ChangedFile {
	path: string;
	added?: number;
	removed?: number;
	lines?: readonly DiffLine[];
}

export const CHANGED_FILES: readonly ChangedFile[] = [
	{
		path: "src/hotkeys/useHotkeys.ts",
		added: 27,
		lines: [
			{ number: 13, code: 'import { hotkeys } from "./registry";' },
			{
				number: 14,
				change: "add",
				code: 'import { openSettings } from "@/settings";',
			},
			{ number: 15, code: "" },
			{ number: 16, code: "export function useHotkeys(scope: Scope) {" },
			{ number: 17, code: "  useEffect(function bind() {" },
			{
				number: 18,
				change: "add",
				code: "    // ⌘, opens Settings from anywhere",
			},
			{
				number: 19,
				change: "add",
				code: '    hotkeys.bind("mod+comma", openSettings,',
			},
			{ number: 20, change: "add", code: "      { global: true });" },
			{ number: 21, code: "    return hotkeys.attach(scope);" },
			{ number: 22, code: "  }, [scope]);" },
			{ number: 23, code: "}" },
		],
	},
	{ path: "src/settings/SettingsDialog.tsx", added: 86 },
	{ path: "src/settings/SettingsPage.tsx", removed: 41 },
	{ path: "src/app/routes.tsx", added: 15 },
];
