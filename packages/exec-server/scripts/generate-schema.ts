import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildJsonSchema } from "../src/protocol/jsonSchema";

const target = join(import.meta.dir, "../src/protocol/exec-v1.schema.json");
writeFileSync(target, `${JSON.stringify(buildJsonSchema(), null, "\t")}\n`);
Bun.spawnSync(["bunx", "@biomejs/biome@2.4.2", "format", "--write", target], {
	stdout: "inherit",
	stderr: "inherit",
});
