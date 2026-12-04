import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { fixtureDir } from "../../../tests/harness.mts";

test("portable plan and diff pages survive their producing processes and stay out of later diffs", () => {
	const repo = fixtureDir("workspace-pages");
	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
	const render = (script: string, arg: string) => {
		const path = fileURLToPath(
			new URL(`../scripts/${script}.mts`, import.meta.url),
		);
		const line = execFileSync(
			process.execPath,
			["--experimental-strip-types", path, "--workspace-page", arg],
			{ cwd: repo, encoding: "utf8" },
		).trim();
		const match = /^(?:Diff|Plan) page: (.+?\.html) \(/.exec(line);
		assert.ok(match?.[1], line);
		assert.ok(
			relative(repo, match[1]).startsWith(join(".local", "den-pages") + sep),
		);
		return { path: match[1], line };
	};

	git("init", "-q");
	writeFileSync(join(repo, "file.txt"), "old\n");
	writeFileSync(
		join(repo, "Plan with spaces.json"),
		'{"title":"A durable plan","steps":[]}',
	);
	git("add", "--", "file.txt", "Plan with spaces.json");
	const tree = git("write-tree");
	writeFileSync(join(repo, "file.txt"), "new\n");

	const plan = render("plan-page", "Plan with spaces.json");
	const firstDiff = render("diff-page", tree);
	const secondDiff = render("diff-page", tree);
	assert.match(readFileSync(plan.path, "utf8"), /A durable plan/);
	assert.match(readFileSync(firstDiff.path, "utf8"), /file\.txt/);
	assert.match(secondDiff.line, /1 file, \+1 −1/);
	assert.notEqual(secondDiff.path, firstDiff.path);
	assert.equal(git("ls-files", "--others", "--exclude-standard"), "");
});
