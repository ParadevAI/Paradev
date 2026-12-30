import { afterEach, describe, expect, mock, test } from "bun:test";

mock.module("renderer/lib/electron-trpc", () => ({
	electronTrpc: {
		createClient: () => ({}),
		external: {
			openUrl: {
				useMutation: () => ({ mutate: mock() }),
			},
		},
	},
}));

mock.module(
	"renderer/routes/_authenticated/_dashboard/components/AddRepositoryModals/hooks/useFolderFirstImport",
	() => ({
		useFolderFirstImport: () => ({ start: async () => null }),
	}),
);

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, fireEvent, render, within } = await import(
	"@testing-library/react"
);
const { ProjectPickerPill } = await import("./ProjectPickerPill");
afterEach(cleanup);

const projects = Array.from({ length: 80 }, (_, index) => ({
	id: `project-${index}`,
	name: `Project ${index}`,
	githubOwner: null,
	githubRepoName: null,
	iconUrl: null,
	needsSetup: false,
}));

function renderPicker(
	overrides: Partial<React.ComponentProps<typeof ProjectPickerPill>> = {},
) {
	render(
		<ProjectPickerPill
			selectedProject={undefined}
			projects={projects}
			onSelectProject={() => {}}
			{...overrides}
		/>,
	);
	return within(document.body);
}

async function openPicker(page: ReturnType<typeof within>) {
	await act(async () => {
		fireEvent.click(page.getByRole("button", { name: "Select project" }));
	});
}

describe("ProjectPickerPill", () => {
	test("keeps long project lists usable with accessible actions", async () => {
		const page = renderPicker();
		await openPicker(page);

		const dialog = page.getByRole("dialog");
		const list = within(dialog).getByRole("listbox");
		expect(
			within(dialog).getByPlaceholderText("Search projects..."),
		).toBeTruthy();
		expect(dialog.className).toContain("h-fit");
		expect(dialog.className).toContain(
			"max-h-[min(24rem,var(--radix-popover-content-available-height))]",
		);
		const command = within(dialog).getByRole("listbox").parentElement;
		expect(command?.className).toContain("min-h-0");
		expect(command?.className).toContain("flex-1");
		expect(list.className).toContain("min-h-0");
		expect(list.className).toContain("flex-1");
		expect(list.className).toContain(
			"max-h-[min(280px,var(--radix-popover-content-available-height))]",
		);
		expect(list.className).toContain("overflow-y-auto");
		expect(
			within(list).getByRole("option", { name: /Project 79$/ }),
		).toBeTruthy();
		expect(
			within(list).getByRole("option", { name: /No project/ }),
		).toBeTruthy();
		expect(
			within(dialog).getByRole("option", { name: "Create new project" }),
		).toBeTruthy();
		expect(
			within(dialog).getByRole("option", { name: "Clone from URL" }),
		).toBeTruthy();
		expect(
			within(dialog).getByRole("option", { name: "Open from folder" }),
		).toBeTruthy();
	});

	test("filters projects and selects the matching project", async () => {
		const onSelectProject = mock(() => {});
		const page = renderPicker({ onSelectProject });
		await openPicker(page);

		const search = page.getByPlaceholderText("Search projects...");
		await act(async () => {
			fireEvent.change(search, { target: { value: "Project 79" } });
		});
		const dialog = page.getByRole("dialog");
		expect(
			within(dialog).getByRole("option", { name: /Project 79$/ }),
		).toBeTruthy();
		expect(
			within(dialog).queryByRole("option", { name: /Project 1$/ }),
		).toBeNull();

		await act(async () => {
			fireEvent.click(
				within(dialog).getByRole("option", { name: /Project 79$/ }),
			);
		});
		expect(onSelectProject).toHaveBeenCalledWith("project-79");
		expect(page.queryByRole("dialog")).toBeNull();
	});

	test("moves the highlight with ArrowDown and selects it with Enter", async () => {
		const onSelectProject = mock(() => {});
		const page = renderPicker({ onSelectProject });
		await openPicker(page);

		const search = page.getByPlaceholderText("Search projects...");
		await act(async () => {
			fireEvent.keyDown(search, { key: "ArrowDown" });
		});
		expect(
			page
				.getByRole("option", { name: /Project 0$/ })
				.getAttribute("aria-selected"),
		).toBe("true");
		await act(async () => {
			fireEvent.keyDown(search, { key: "Enter" });
		});
		expect(onSelectProject).toHaveBeenCalledWith("project-0");
		expect(page.queryByRole("dialog")).toBeNull();
	});
});
