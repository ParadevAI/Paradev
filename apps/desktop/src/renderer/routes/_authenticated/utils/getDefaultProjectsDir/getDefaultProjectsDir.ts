const PROJECTS_DIR_NAME = "Paradev";

export function getDefaultProjectsDir(homeDir: string): string {
	const separator =
		homeDir.includes("\\") && !homeDir.includes("/") ? "\\" : "/";
	const home = homeDir.endsWith(separator) ? homeDir.slice(0, -1) : homeDir;
	return `${home}${separator}${PROJECTS_DIR_NAME}`;
}
