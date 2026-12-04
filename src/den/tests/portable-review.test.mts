import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(
	new URL("../../../dist/codex/den/scripts/review.mjs", import.meta.url),
);
interface Response {
	run: string;
	request: { id: string; agent_type: string; message: string };
	findingsPage: string;
	fullResult: string;
	triage: string;
	result: { status: string; deferred: unknown[]; findings: string[] };
}
function fixture(t: TestContext) {
	const root = mkdtempSync(join(tmpdir(), "den-portable-review-test-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const repo = mkdtempSync(join(root, "project-"));
	const git = (args: string[]) => {
		const child = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
		assert.equal(child.status, 0, child.stderr);
		return child.stdout.trim();
	};
	git(["init", "--quiet"]);
	const since = git(["write-tree"]);
	writeFileSync(join(repo, "new.txt"), "one\ntwo\n");

	const input = join(root, "input.json");
	const reply = join(root, "reply.json");
	const invoke = (args: string[], valid = true): Response => {
		const child = spawnSync(process.execPath, [cli, ...args], {
			encoding: "utf8",
			cwd: repo,
		});
		if (valid) {
			assert.equal(child.status, 0, child.stderr);
			return JSON.parse(child.stdout) as Response;
		}
		assert.equal(child.status, 1);
		assert.match(child.stderr, /Review incomplete:/);
		return {} as Response;
	};
	const start = (kind: string, args: Record<string, unknown>) => {
		writeFileSync(
			input,
			JSON.stringify({ repo, goal: "Keep the input intact.", ...args }),
		);
		return invoke(["start", kind, input]);
	};
	const submit = (stage: Response, report: unknown, valid = true) => {
		writeFileSync(reply, JSON.stringify(report));
		return invoke(["submit", stage.run, stage.request.id, reply], valid);
	};
	return {
		repo,
		since,
		start,
		submit,
		untracked: () => git(["ls-files", "--others", "--exclude-standard"]),
		next: (dir: string) => invoke(["next", dir]),
	};
}

const declarations = {
	deviations: [],
	choices: [],
	unsure: [],
	verification: "checked",
};
const counted = { inScope: 0, rewritten: 0, added: 0 };
const comments = {
	counts: { doc: counted, inline: { ...counted, cut: 0 } },
	gaps: [],
};
const finding = {
	id: "input",
	kind: "P1",
	title: "Preserve the input",
	path: "new.txt",
	line: 2,
	scenario: "Replacing the input truncates its contents.",
	preExisting: false,
};

test("a portable review resumes the pending stage, accepts only valid replies, and keeps its first diff", (t) => {
	const f = fixture(t);
	const plan = join(dirname(f.repo), "approved plan");
	const step = "handle_input";
	writeFileSync(
		plan,
		JSON.stringify({
			title: "Loading",
			goal: "Keep the original input intact.",
			steps: [
				{ id: step, title: "Handle the empty input", status: "inProgress" },
				{ id: "later", title: "Change the cache", status: "inProgress" },
			],
		}),
	);
	const review = f.start("review-and-fix", {
		plan,
		step,
		goal: undefined,
		since: f.since,
		rulings: ["Users can replace inputs."],
		leadCalls: ["The lead deferred renaming."],
	});
	assert.equal(review.request.agent_type, "den-reviewer");
	const source = `Plan: ${plan}\nStep: ${step}`;
	assert.ok(review.request.message.includes(source));
	assert.doesNotMatch(review.request.message, /Goal:/);
	const original = spawnSync(
		process.execPath,
		[
			"--experimental-strip-types",
			join(dirname(cli), "plan-step.mts"),
			plan,
			step,
		],
		{ encoding: "utf8" },
	);
	assert.equal(original.status, 0, original.stderr);
	assert.match(original.stdout, /Keep the original input intact/);
	assert.match(original.stdout, /Handle the empty input/);
	assert.doesNotMatch(original.stdout, /Change the cache/);
	assert.equal(f.untracked(), "new.txt");
	assert.match(
		review.request.message,
		/user has settled.*1\. Users can replace inputs\./s,
	);
	assert.match(
		review.request.message,
		/lead has made.*2\. The lead deferred renaming\./s,
	);

	f.submit(review, { findings: [{ ...finding, line: "bad" }] }, false);
	f.submit(review, { findings: [finding, finding] }, false);
	assert.deepEqual(f.next(review.run).request, review.request);

	const deferred = {
		...finding,
		id: "docs",
		kind: "P3",
		title: "Document retry",
	};
	const report = { findings: [finding, deferred] };
	const fix = f.submit(review, report);
	assert.equal(fix.request.agent_type, "den-finding-fixer");
	assert.ok(fix.request.message.includes(source));
	assert.ok(fix.request.message.includes(finding.scenario));
	const previousPage = readFileSync(fix.findingsPage, "utf8");
	assert.ok(previousPage.includes(finding.title));
	writeFileSync(join(f.repo, "new.txt"), "fixed\n");
	assert.deepEqual(f.submit(review, report).request, fix.request);
	f.submit(review, { findings: [] }, false);

	const closure = f.submit(fix, declarations);
	assert.equal(closure.request.agent_type, "den-closure-verifier");
	assert.ok(closure.request.message.includes(source));
	f.submit(closure, { verdicts: [], opened: [] }, false);
	const comment = f.submit(closure, {
		verdicts: [{ id: "input", verdict: "CLOSED", reason: "input preserved" }],
		opened: [],
	});
	assert.equal(comment.request.agent_type, "den-comment-reviewer");
	const done = f.submit(comment, comments);
	assert.equal(done.result.status, "clean");
	assert.match(done.triage, /triage/);
	assert.deepEqual(done.result.deferred, [
		{
			id: "docs",
			kind: "P3",
			title: "Document retry",
			path: "new.txt",
			line: 2,
		},
	]);
	assert.ok(readFileSync(done.fullResult, "utf8").includes(deferred.scenario));
	assert.equal(readFileSync(done.findingsPage, "utf8"), previousPage);
	assert.deepEqual(f.next(done.run), done);
	assert.deepEqual(f.submit(comment, comments), done);
});

test("quality-review accepts an empty text report, keeps full findings, and rejects IDs from another run", (t) => {
	const f = fixture(t);
	const first = f.start("quality-review", { range: "HEAD" });
	const other = f.start("quality-review", { range: "HEAD" });
	assert.equal(first.request.agent_type, "den-quality-reviewer");
	f.submit(first, null, false);
	f.submit({ ...first, request: other.request }, "", false);
	assert.deepEqual(f.next(first.run).request, first.request);
	assert.deepEqual(f.submit(first, "").result.findings, []);
	const heading = "[quality] shape | Name the shape | new.txt:1";
	const report = heading + "\nA detail the lead can read from the full report.";
	const outcome = f.submit(other, report);
	assert.deepEqual(outcome.result.findings, [heading]);
	assert.equal(JSON.parse(readFileSync(outcome.fullResult, "utf8")), report);
});
