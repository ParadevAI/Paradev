import { expect, test } from "bun:test";
import { arrangeRepositories } from "./arrangeRepositories";

const web = { id: "1", fullName: "acme/Web" };
const api = { id: "2", fullName: "acme/api" };
const docs = { id: "3", fullName: "acme/docs" };

test("picked repositories lead in the order picked and stay through a search", () => {
	expect(arrangeRepositories([web, api, docs], ["3", "1"], "")).toEqual({
		selected: [docs, web],
		shown: [docs, web, api],
	});
	expect(arrangeRepositories([web, api, docs], ["3"], " WEB ").shown).toEqual([
		docs,
		web,
	]);
});

test("a pick the list no longer has is dropped", () => {
	expect(arrangeRepositories([web], ["2", "1"], "").selected).toEqual([web]);
});
