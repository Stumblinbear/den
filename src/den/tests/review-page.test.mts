import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { fixtureDir } from "../../../tests/harness.mts";
import type { ReviewFinding } from "../lib/review-page.mts";

const script = fileURLToPath(
	new URL("../scripts/write-review-page.mts", import.meta.url),
);

function finding(id: string, path: string): ReviewFinding {
	return {
		id,
		title: id,
		kind: "P1",
		path,
		line: 2,
		scenario: `Failure <${id}>`,
		preExisting: false,
	};
}

test("the review page anchors comments on both sides, keeps unmapped findings, and preserves its first snapshot", () => {
	const repo = fixtureDir("review-page-repo");
	const run = fixtureDir("review-page-output");
	const git = (...args: string[]) =>
		execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
	git("init", "-q");
	mkdirSync(join(repo, "scope"));
	const path = "scope/file with spaces.md";
	const file = join(repo, path);
	writeFileSync(file, "first\nold line\nend\n");
	git("add", "--", path);
	const base = git("write-tree");
	writeFileSync(file, "first\nnew line\nend\n");
	writeFileSync(join(repo, "scope/new.txt"), "one\nuntracked text\n");
	writeFileSync(join(repo, "elsewhere.txt"), "outside the selected paths\n");

	const findings = [
		{
			...finding("new", path),
			evidence: "Test & results",
			repair: "Use <safe>",
		},
		{ ...finding("old", path), side: "old" },
		finding("untracked", "scope/new.txt"),
		finding("absent", "elsewhere.txt"),
		{ ...finding("beyond-hunk", path), line: 100 },
	];
	const render = () =>
		execFileSync(
			process.execPath,
			[
				"--experimental-strip-types",
				script,
				repo,
				`${base} -- "${path}" scope/new.txt`,
				"-",
				run,
			],
			{ encoding: "utf8", input: JSON.stringify({ findings }) },
		).trim();
	const output = render();
	assert.equal(output, join(run, "review", "findings.html"));
	const html = readFileSync(output, "utf8");
	assert.match(
		html,
		/old line<\/td><\/tr><tr><td class="annotation" colspan="3"><article id="finding-2"/,
	);
	assert.match(
		html,
		/new line<\/td><\/tr><tr><td class="annotation" colspan="3"><article id="finding-1"/,
	);
	assert.match(
		html,
		/untracked text<\/td><\/tr><tr><td class="annotation" colspan="3"><article id="finding-3"/,
	);
	assert.match(
		html,
		/Findings outside the displayed lines<\/h2><article id="finding-4"/,
	);
	assert.ok(html.includes('id="finding-5"'));
	assert.ok(html.includes('href="#finding-1"'));
	assert.ok(html.includes("Test &amp; results"));
	assert.ok(html.includes("Use &lt;safe&gt;"));
	assert.equal(html.match(/Failure &lt;new&gt;/g)?.length, 1);
	assert.ok(!html.includes("outside the selected paths"));
	writeFileSync(file, "fixed the finding\n");
	assert.equal(readFileSync(render(), "utf8"), html);
});

test("the reviewer can still read a finding when Git cannot render its range", () => {
	const repo = fixtureDir("review-page-error");
	const run = fixtureDir("review-page-report");
	const result = spawnSync(
		process.execPath,
		["--experimental-strip-types", script, repo, "HEAD", "-", run],
		{
			encoding: "utf8",
			input: JSON.stringify([finding("missing", "file.md")]),
		},
	);
	assert.equal(result.status, 0, result.stderr);
	const html = readFileSync(result.stdout.trim(), "utf8");
	assert.match(html, /Not inside a git repository/);
	assert.match(html, /Findings outside the displayed lines/);
	assert.match(html, /Failure &lt;missing&gt;/);
});
