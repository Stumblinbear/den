import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";

test("Codex role installation handles refresh, collisions, retired roles and both scopes", (t) => {
	const root = mkdtempSync(join(tmpdir(), "den role test-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const pkg = join(root, "plugin");
	const source = join(pkg, "agents");
	const personal = join(root, "profile");
	const project = join(root, "project");
	const cli = join(pkg, "install-roles.mjs");
	mkdirSync(source, { recursive: true });
	mkdirSync(project);
	cpSync(new URL("../hosts/codex/install-roles.mjs", import.meta.url), cli);
	cpSync(new URL("../lib/shared/", import.meta.url), join(pkg, "lib/shared"), {
		recursive: true,
	});
	const run = (...args: string[]) =>
		spawnSync(process.execPath, ["--experimental-strip-types", cli, ...args], {
			// biome-ignore lint/style/noProcessEnv: use the same runtime with a disposable profile.
			env: { ...process.env, CODEX_HOME: personal },
			encoding: "utf8",
		});
	const body = (name: string, instruction: string) =>
		`name = "${name}"\ndescription = "Test role"\ndeveloper_instructions = "${instruction}"\n`;
	const role = "den-reviewer";
	const file = `${role}.toml`;
	const destination = join(personal, "agents", file);
	writeFileSync(join(source, file), body(role, "old"));
	assert.equal(run("install", "--user").status, 0);
	assert.match(readFileSync(destination, "utf8"), /"old"/);
	assert.match(run("install", "--user").stdout, /0 role file/);

	const conflict = join(personal, "agents", "den-surveyor.toml");
	writeFileSync(conflict, "personal definition");
	writeFileSync(
		join(source, "den-surveyor.toml"),
		body("den-surveyor", "survey"),
	);
	writeFileSync(join(source, file), body(role, "new"));
	assert.notEqual(run("install", "--user").status, 0);
	assert.equal(readFileSync(conflict, "utf8"), "personal definition");
	assert.match(readFileSync(destination, "utf8"), /"old"/);
	rmSync(conflict);
	assert.equal(run("install", "--user").status, 0);
	assert.match(readFileSync(destination, "utf8"), /"new"/);
	rmSync(join(source, "den-surveyor.toml"));
	assert.equal(run("install", "--user").status, 0);
	assert.equal(existsSync(conflict), false);

	const installed = readFileSync(destination, "utf8");
	writeFileSync(destination, `${installed}# local edit\n`);
	assert.notEqual(run("remove", "--user").status, 0);
	assert.match(readFileSync(destination, "utf8"), /local edit/);
	writeFileSync(destination, installed);
	writeFileSync(conflict, "unrelated file");
	assert.equal(run("install", "--project", project).status, 0);
	const projectRole = join(project, ".codex", "agents", file);
	assert.equal(readFileSync(projectRole, "utf8"), installed);
	assert.equal(run("remove", "--user").status, 0);
	assert.equal(existsSync(destination), false);
	assert.equal(existsSync(projectRole), true);
	assert.equal(readFileSync(conflict, "utf8"), "unrelated file");
	assert.equal(run("remove", "--project", project).status, 0);
	assert.equal(existsSync(projectRole), false);
	assert.match(run("remove", "--project", project).stdout, /0 role file/);
});
