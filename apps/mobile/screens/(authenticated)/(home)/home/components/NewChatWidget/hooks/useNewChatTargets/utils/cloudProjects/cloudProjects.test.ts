import { expect, test } from "bun:test";
import { cloudProjects } from "./cloudProjects";

const repository = (fullName: string) => {
	const [owner = "", name = ""] = fullName.split("/");
	return { fullName, owner, name };
};

test("one project per repository an environment opens, by name", () => {
	expect(
		cloudProjects([
			{ repositories: [repository("acme/web"), repository("acme/docs")] },
			{ repositories: [repository("Acme/Web")] },
			{ repositories: [repository("acme/api")] },
			{ repositories: [] },
		]),
	).toEqual([
		{
			id: "acme/api",
			name: "api",
			iconUrl: "https://github.com/acme.png?size=64",
		},
		{
			id: "acme/web",
			name: "web",
			iconUrl: "https://github.com/acme.png?size=64",
		},
	]);
});
