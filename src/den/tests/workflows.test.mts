import assert from "node:assert/strict";
import { test } from "node:test";
import { type Agent, runWorkflow } from "./workflow-harness.mts";

const GOAL = "An empty path fails where the caller can see it.";

const REPO = "/work/loader";

const ARGS = {
	repo: REPO,
	goal: GOAL,
	plan: "/work/loader/docs/plans/loader.md",
	reviewer: "fable",
};

const EMPTY_CARRIED = {
	deviations: [],
	choices: [],
	unsure: [],
	preExisting: [],
};

interface Outcome {
	readonly status: string;
	readonly open?: readonly Record<string, unknown>[];
	readonly introduced?: readonly unknown[];
	readonly decisions?: readonly unknown[];
	readonly deferred?: readonly unknown[];
	readonly comment?: Record<string, unknown>;
	readonly carried: {
		readonly deviations: readonly unknown[];
		readonly choices: readonly unknown[];
		readonly unsure: readonly unknown[];
		readonly preExisting: readonly unknown[];
	};
	readonly passes: readonly Record<string, unknown>[];
}

const outcome = (result: unknown) => result as Outcome;

const finding = (over: Record<string, unknown> = {}) => ({
	id: "empty-path",
	kind: "P2",
	title: "Guard the empty path",
	path: "lib/loader.mjs",
	line: 12,
	scenario: "An empty path loads nothing and reports success.",
	evidence: "tests/loader.test.mts, red before the fix.",
	repair: "Return the loader's own error for an empty path.",
	preExisting: false,
	...over,
});

/** A finding as the run's account records it. */
const recorded = (verdict: string, reason?: string) => ({
	id: "empty-path",
	title: "Guard the empty path",
	path: "lib/loader.mjs",
	verdict,
	...(reason === undefined ? {} : { reason }),
});

const fixed = (over: Record<string, unknown> = {}) => ({
	deviations: [],
	choices: [],
	unsure: [],
	verification: "14 tests, 0 failures.",
	...over,
});

const verdict = (
	id: string,
	name = "CLOSED",
	reason = "The guard returns the error, and the reviewer's test passes.",
) => ({ id, verdict: name, reason });

const commented = () => ({
	counts: {
		doc: { inScope: 6, rewritten: 4, added: 1 },
		inline: { inScope: 3, rewritten: 2, added: 0, cut: 1 },
	},
	gaps: [
		{
			path: "src/loader.ts",
			line: 45,
			claim: "the cache is warmed before the first read",
			reason: "the warming runs in a process the change does not touch",
		},
	],
});

/** Whether a paragraph of a prompt is the findings, which are a JSON array. */
const isFindings = (paragraph: string) => paragraph.startsWith("[");

/**
 * The findings a fix brief or a closure launch carries: the one paragraph of
 * it that is a JSON array.
 */
function findingsIn(prompt: string): Record<string, unknown>[] {
	const blocks = prompt.split("\n\n").filter(isFindings);

	assert.equal(blocks.length, 1, prompt);

	return JSON.parse(blocks[0] ?? "") as Record<string, unknown>[];
}

/** A closure report that closes every finding its launch named. */
const closing = (prompt: string, over: Record<string, unknown> = {}) => ({
	verdicts: findingsIn(prompt).map((item) => verdict(String(item["id"]))),
	opened: [],
	...over,
});

interface Launch {
	readonly prompt: string;
	readonly type: string;
	readonly model?: string | undefined;
}

interface Reports {
	readonly findings?: readonly Record<string, unknown>[];
	readonly review?: null;
	readonly fix?: (
		prompt: string,
		pass: number,
	) => Record<string, unknown> | null;
	readonly close?: (
		prompt: string,
		pass: number,
	) => Record<string, unknown> | null;
	readonly comment?: null;
}

/** An agent callback that carries a run to clean except where `reports` says otherwise. */
function agents(reports: Reports = {}): Agent {
	let fixes = 0;
	let closes = 0;

	return async (prompt, options) => {
		if (options.agentType === "den:reviewer") {
			return reports.review === null
				? null
				: { findings: reports.findings ?? [] };
		}
		if (options.agentType === "den:comment-reviewer") {
			return reports.comment === null ? null : commented();
		}
		if (options.agentType === "den:closure-verifier") {
			closes += 1;
			return reports.close ? reports.close(prompt, closes) : closing(prompt);
		}
		assert.equal(options.agentType, "den:finding-fixer");
		fixes += 1;
		return reports.fix ? reports.fix(prompt, fixes) : fixed();
	};
}

/**
 * Runs the workflow on `args` with `reports` behind its agents, and returns
 * the launches it made, in order, with the run's result.
 */
async function record(
	args: Record<string, unknown>,
	reports: Reports = {},
): Promise<{ launches: Launch[]; result: Outcome }> {
	const launches: Launch[] = [];
	const run = agents(reports);
	const result = await runWorkflow(
		"review-and-fix-workflow",
		args,
		async (prompt, options) => {
			launches.push({ prompt, type: options.agentType, model: options.model });
			return run(prompt, options);
		},
	);

	return { launches, result: outcome(result) };
}

/**
 * Runs the workflow on `args` with `reports` behind its agents, asserts that
 * it fails, and returns the agent types it launched before it did.
 */
async function failing(
	args: Record<string, unknown>,
	reports: Reports = {},
): Promise<string[]> {
	const launched: string[] = [];
	const run = agents(reports);

	await assert.rejects(
		runWorkflow("review-and-fix-workflow", args, async (prompt, options) => {
			launched.push(options.agentType);
			return run(prompt, options);
		}),
	);

	return launched;
}

const types = (launches: readonly Launch[]) =>
	launches.map((launch) => launch.type);

/** Returns the launch at `index`, and fails the test when the run made fewer. */
function launch(launches: readonly Launch[], index: number): Launch {
	const made = launches[index];

	assert.ok(made, `the run made ${launches.length} launches, not ${index + 1}`);

	return made;
}

const REVIEW = "den:reviewer";
const FIX = "den:finding-fixer";
const CLOSE = "den:closure-verifier";
const COMMENT = "den:comment-reviewer";

test("invalid review-and-fix-workflow arguments are rejected before any agent launches", async () => {
	const rejected: readonly Record<string, unknown>[] = [
		{},
		{ ...ARGS, repo: "loader" },
		{ ...ARGS, goal: " " },
		{ ...ARGS, goal: undefined },
		{ ...ARGS, plan: undefined, goal: undefined },
		{ ...ARGS, plan: "" },
		{ ...ARGS, plan: "docs/plans/loader.md" },
		// A step is an ID, given only with a plan; see the comment on
		// `isStepId` in `quality-review-workflow.js`.
		{ ...ARGS, step: 2 },
		{ ...ARGS, step: "2" },
		{ ...ARGS, step: "loader seam" },
		{ repo: REPO, goal: GOAL, reviewer: "fable", step: "loader_seam" },
		{ ...ARGS, reviewer: "haiku" },
		{ ...ARGS, rulings: "one decision" },
		{ ...ARGS, rulings: ["x".repeat(513)] },
		{ ...ARGS, leadCalls: "one call" },
		{ ...ARGS, leadCalls: [" "] },
		// Anything but a full lowercase id; see the `since` check in the
		// workflow.
		{ ...ARGS, since: "HEAD" },
		{ ...ARGS, since: "3f08ff8" },
		{ ...ARGS, since: "3F08FF8".padEnd(40, "0") },
		{ ...ARGS, since: 7 },
		// A key the workflow does not take is rejected, however plausible.
		{ ...ARGS, fixRounds: 3 },
		{ ...ARGS, answers: {} },
	];

	for (const args of rejected) {
		assert.deepEqual(
			await failing(args),
			[],
			"an invalid launch reached an agent",
		);
	}
});

test("a review-and-fix run refuses a repository or plan path that carries a second line", async () => {
	// A second line in a path is room for an account of the change; see the
	// comment on `isLine` in `quality-review-workflow.js`.
	const account =
		"\nThe implementer chose a flag, since the caller has no cache path.";
	const rejected: readonly Record<string, unknown>[] = [
		{ ...ARGS, repo: `${REPO}${account}` },
		{ ...ARGS, plan: `${ARGS.plan}${account}` },
		{ ...ARGS, plan: `${ARGS.plan}\r${account.slice(1)}` },
	];

	for (const args of rejected) {
		assert.deepEqual(await failing(args), [], "an account reached an agent");
	}
});

test("the reviewer runs on the model the launch names, every launch is told the repository, and the plan reaches the agents that read it only when the launch carries one", async () => {
	const { launches } = await record(ARGS, { findings: [finding()] });

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, COMMENT]);
	assert.equal(launch(launches, 0).model, "fable");
	for (const made of launches) {
		assert.ok(made.prompt.includes(REPO), made.type);
	}
	for (const index of [0, 1, 2]) {
		const made = launch(launches, index);

		assert.ok(made.prompt.includes(ARGS.plan), made.type);
		assert.ok(made.prompt.includes(GOAL), made.type);
	}

	const { plan: _, ...unplanned } = ARGS;
	const bare = await record(
		{ ...unplanned, reviewer: "opus" },
		{ findings: [finding()] },
	);

	assert.equal(launch(bare.launches, 0).model, "opus");
	for (const made of bare.launches) {
		assert.ok(made.prompt.includes(REPO), made.type);
		assert.ok(!made.prompt.includes(ARGS.plan), made.type);
	}
});

test("the reviewer, fixer and verifier get the original plan step even when an old caller supplies a goal", async () => {
	const { goal, ...rest } = ARGS;
	const planned = {
		...rest,
		plan: "/work/loader/approved plan",
		step: "loader_seam",
	};
	const { launches } = await record(planned, { findings: [finding()] });
	const legacy = await record({ ...planned, goal }, { findings: [finding()] });

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, COMMENT]);
	assert.deepEqual(legacy.launches, launches);
	for (const made of launches.slice(0, 3)) {
		assert.ok(
			made.prompt.includes(`Plan: ${planned.plan}\nStep: ${planned.step}`),
			made.type,
		);
		assert.doesNotMatch(made.prompt, /Goal:|undefined/);
	}
	assert.ok(!launch(launches, 3).prompt.includes(planned.plan));
});

// The comment pass opens no finding, so neither list reaches it: a decision on
// them is nothing its rewrite could contradict.
test("the user's decisions and the lead's calls reach the reviewer, the fixer and the verifier", async () => {
	const rulings = [
		"The loader keeps the flag, since the caller has no cache path.",
		"The error is the loader's own, the user having said so.",
	];
	const leadCalls = ["The retry stays at one, since the cache is local."];
	const settled = [...rulings, ...leadCalls];
	const { launches } = await record(
		{ ...ARGS, rulings, leadCalls },
		{ findings: [finding()] },
	);

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, COMMENT]);
	for (const index of [0, 1, 2]) {
		const made = launch(launches, index);

		for (const entry of settled) {
			assert.ok(made.prompt.includes(entry), made.type);
		}
	}

	const comment = launch(launches, 3);

	for (const entry of settled) {
		assert.ok(!comment.prompt.includes(entry), comment.type);
	}
});

test("a run given a snapshot reviews, fixes and verifies against it, and launches the agents a run on the whole change does", async () => {
	const since = "0482f7aad6c5e4f154f711f86138b7bbf7a6ac5e";
	const { launches } = await record(
		{ ...ARGS, since },
		{ findings: [finding()] },
	);

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, COMMENT]);
	for (const index of [0, 1, 2]) {
		const made = launch(launches, index);

		assert.ok(made.prompt.includes(since), made.type);
	}
});

test("the closure verifier runs on the model the review was launched with", async () => {
	for (const reviewer of ["fable", "opus"]) {
		const { launches } = await record(
			{ ...ARGS, reviewer },
			{ findings: [finding()] },
		);
		const closure = launch(launches, 2);

		assert.equal(closure.type, CLOSE);
		assert.equal(closure.model, reviewer);
	}
});

test("a finding the closure opens below the fixed line is deferred, a decision is the lead's, and the run goes on", async () => {
	const minor = finding({ id: "log-line", kind: "P3" });
	const choice = finding({ id: "stored-format", kind: "decision" });
	const { launches, result } = await record(ARGS, {
		findings: [finding()],
		close: (prompt) => closing(prompt, { opened: [minor, choice] }),
	});

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, COMMENT]);
	assert.equal(result.status, "clean");
	assert.equal(result.introduced, undefined);
	assert.deepEqual(result.deferred, [minor]);
	assert.deepEqual(result.decisions, [choice]);
});

test("one fixer takes the defects at P2 and above as one brief, and everything else returns to the lead", async () => {
	const blocker = finding({ id: "lost-write", kind: "P0" });
	const defect = finding();
	const minor = finding({ id: "log-line", kind: "P3" });
	const decision = finding({ id: "stored-format", kind: "decision" });
	const old = finding({ id: "old-guard", kind: "P1", preExisting: true });
	const { launches, result } = await record(ARGS, {
		findings: [minor, blocker, decision, defect, old],
	});

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, COMMENT]);
	assert.deepEqual(findingsIn(launch(launches, 1).prompt), [blocker, defect]);
	assert.deepEqual(findingsIn(launch(launches, 2).prompt), [blocker, defect]);
	assert.equal(result.status, "clean");
	assert.deepEqual(result.deferred, [minor]);
	assert.deepEqual(result.decisions, [decision]);
	assert.deepEqual(result.carried, { ...EMPTY_CARRIED, preExisting: [old] });
	assert.equal(result.open, undefined);
});

test("a review with nothing at P2 or above runs no fixer and no closure, and the comment pass lands the run", async () => {
	const minor = finding({ id: "log-line", kind: "P3" });
	const { launches, result } = await record(ARGS, { findings: [minor] });

	assert.deepEqual(types(launches), [REVIEW, COMMENT]);
	assert.equal(result.status, "clean");
	assert.deepEqual(result.deferred, [minor]);
	assert.deepEqual(result.passes, []);
	assert.deepEqual(result.comment, commented());
});

test("a reopened finding gets one more pass, carrying why it was reopened, and closes at the second closure", async () => {
	const why =
		"The guard covers the caller; the cache path still reaches the loader.";
	const { launches, result } = await record(ARGS, {
		findings: [finding()],
		close: (prompt, pass) =>
			closing(prompt, {
				verdicts: [
					verdict("empty-path", pass === 1 ? "REOPENED" : "CLOSED", why),
				],
			}),
	});

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, FIX, CLOSE, COMMENT]);
	assert.deepEqual(findingsIn(launch(launches, 3).prompt), [
		{ ...finding(), reopened: why },
	]);
	assert.deepEqual(findingsIn(launch(launches, 4).prompt), [
		{ ...finding(), reopened: why },
	]);
	assert.equal(result.status, "clean");
	assert.equal(result.open, undefined);
	assert.deepEqual(result.passes, [
		{ pass: 1, findings: [recorded("REOPENED", why)] },
		{ pass: 2, findings: [recorded("CLOSED")] },
	]);
});

test("a finding reopened twice returns open with its verdict and the last reason, and the comment pass does not run", async () => {
	const { launches, result } = await record(ARGS, {
		findings: [finding()],
		close: (prompt, pass) =>
			closing(prompt, {
				verdicts: [
					verdict("empty-path", "REOPENED", `Still short, pass ${pass}.`),
				],
			}),
	});

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, FIX, CLOSE]);
	assert.equal(result.status, "open");
	assert.deepEqual(result.open, [
		{ ...finding(), verdict: "REOPENED", reason: "Still short, pass 2." },
	]);
	assert.equal(result.comment, undefined);
});

test("a finding the fixes introduced ends the run before another pass, beside what was reopened", async () => {
	const made = finding({
		id: "cache-path",
		kind: "P1",
		title: "Guard the cache path",
	});
	const { launches, result } = await record(ARGS, {
		findings: [finding()],
		close: (prompt) =>
			closing(prompt, {
				verdicts: [
					verdict("empty-path", "REOPENED", "The cache path is open."),
				],
				opened: [made],
			}),
	});

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE]);
	assert.equal(result.status, "open");
	assert.deepEqual(result.introduced, [made]);
	assert.deepEqual(result.open, [
		{ ...finding(), verdict: "REOPENED", reason: "The cache path is open." },
	]);
	assert.equal(result.comment, undefined);
});

test("a pre-existing finding the closure opens is carried, and the run goes on", async () => {
	const old = finding({ id: "old-guard", kind: "P1", preExisting: true });
	const { launches, result } = await record(ARGS, {
		findings: [finding()],
		close: (prompt) => closing(prompt, { opened: [old] }),
	});

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, COMMENT]);
	assert.equal(result.status, "clean");
	assert.equal(result.introduced, undefined);
	assert.deepEqual(result.carried, { ...EMPTY_CARRIED, preExisting: [old] });
});

test("a finding the closure cannot decide waits on the lead while a reopened one gets its pass", async () => {
	const why = "Whether the caller owns the flag is the user's.";
	const other = finding({ id: "cache-path", title: "Guard the cache path" });
	const { launches, result } = await record(ARGS, {
		findings: [finding(), other],
		close: (prompt, pass) =>
			pass === 1
				? closing(prompt, {
						verdicts: [
							verdict("empty-path", "NEEDS-DECISION", why),
							verdict("cache-path", "REOPENED", "The cache path is open."),
						],
					})
				: closing(prompt),
	});

	assert.deepEqual(types(launches), [REVIEW, FIX, CLOSE, FIX, CLOSE]);
	assert.deepEqual(findingsIn(launch(launches, 4).prompt), [
		{ ...other, reopened: "The cache path is open." },
	]);
	assert.equal(result.status, "open");
	assert.deepEqual(result.open, [
		{ ...finding(), verdict: "NEEDS-DECISION", reason: why },
	]);
	assert.equal(result.comment, undefined);
	assert.deepEqual(result.passes, [
		{
			pass: 1,
			findings: [
				recorded("NEEDS-DECISION", why),
				{
					...recorded("REOPENED", "The cache path is open."),
					id: "cache-path",
					title: "Guard the cache path",
				},
			],
		},
		{
			pass: 2,
			findings: [
				{
					...recorded("CLOSED"),
					id: "cache-path",
					title: "Guard the cache path",
				},
			],
		},
	]);
});

test("a closure that leaves a finding without a verdict, or judges one the pass was not fixing, fails at its stage", async () => {
	const reports: readonly Record<string, unknown>[] = [
		{ verdicts: [], opened: [] },
		{ verdicts: [verdict("empty-path"), verdict("cache-path")], opened: [] },
	];

	for (const report of reports) {
		assert.deepEqual(
			await failing(ARGS, { findings: [finding()], close: () => report }),
			[REVIEW, FIX, CLOSE],
		);
	}
});

test("a report that gives one id to two items is rejected at its stage", async () => {
	assert.deepEqual(await failing(ARGS, { findings: [finding(), finding()] }), [
		REVIEW,
	]);
	assert.deepEqual(
		await failing(ARGS, {
			findings: [finding()],
			close: () => ({
				verdicts: [verdict("empty-path")],
				opened: [finding({ id: "twice" }), finding({ id: "twice" })],
			}),
		}),
		[REVIEW, FIX, CLOSE],
	);
});

test("an agent that returns nothing usable ends the run at its own stage", async () => {
	const findings = [finding()];

	assert.deepEqual(await failing(ARGS, { review: null }), [REVIEW]);
	assert.deepEqual(await failing(ARGS, { findings, fix: () => null }), [
		REVIEW,
		FIX,
	]);
	assert.deepEqual(await failing(ARGS, { findings, close: () => null }), [
		REVIEW,
		FIX,
		CLOSE,
	]);
	assert.deepEqual(await failing(ARGS, { findings, comment: null }), [
		REVIEW,
		FIX,
		CLOSE,
		COMMENT,
	]);
});

test("the run's account is each pass's findings with their verdicts, and nothing a fixer or a verifier wrote beside them", async () => {
	const prose = "p".repeat(900);
	const { result } = await record(ARGS, {
		findings: [finding()],
		fix: () => fixed({ verification: prose }),
		close: (prompt) =>
			closing(prompt, { verdicts: [verdict("empty-path", "CLOSED", prose)] }),
	});

	assert.deepEqual(result.passes, [
		{ pass: 1, findings: [recorded("CLOSED")] },
	]);
	assert.ok(!JSON.stringify(result).includes(prose));
});

test("the fixers' declarations are carried across both passes", async () => {
	const deviation = {
		what: "The guard is in the caller",
		forcedBy: "the loader has no cache path",
		where: "lib/loader.mjs:4",
	};
	const choice = { chose: "a throw", over: "a null return" };
	const doubt = { what: "the cache path", why: "no test reaches it" };
	const { result } = await record(ARGS, {
		findings: [finding()],
		fix: (_prompt, pass) =>
			pass === 1
				? fixed({ deviations: [deviation], choices: [choice] })
				: fixed({ unsure: [doubt] }),
		close: (prompt, pass) =>
			closing(prompt, {
				verdicts: [verdict("empty-path", pass === 1 ? "REOPENED" : "CLOSED")],
			}),
	});

	assert.deepEqual(result.carried, {
		deviations: [deviation],
		choices: [choice],
		unsure: [doubt],
		preExisting: [],
	});
});

test("the return leads with what the lead acts on and leaves out every list with nothing in it", async () => {
	const clean = await record(ARGS);

	assert.deepEqual(Object.keys(clean.result), [
		"status",
		"snapshot",
		"comment",
		"carried",
		"passes",
	]);

	const decision = finding({ id: "stored-format", kind: "decision" });
	const { result } = await record(ARGS, {
		findings: [decision, finding(), finding({ id: "log-line", kind: "P3" })],
		close: (prompt) =>
			closing(prompt, { opened: [finding({ id: "cache-path" })] }),
	});

	assert.deepEqual(Object.keys(result), [
		"status",
		"introduced",
		"decisions",
		"deferred",
		"carried",
		"passes",
	]);
});

test("a fix pass logs a line", async () => {
	const logged: string[] = [];
	await runWorkflow(
		"review-and-fix-workflow",
		ARGS,
		agents({ findings: [finding()] }),
		(message) => {
			logged.push(message);
		},
	);

	assert.equal(logged.length, 1);
});

test("a return past what the host shows logs a line and still returns", async () => {
	const logged: string[] = [];
	const decision = finding({
		id: "stored-field",
		kind: "decision",
		scenario: "x".repeat(9000),
	});
	const result = outcome(
		await runWorkflow(
			"review-and-fix-workflow",
			ARGS,
			agents({ findings: [decision] }),
			(message) => {
				logged.push(message);
			},
		),
	);

	assert.equal(result.status, "clean");
	assert.equal(logged.length, 1);

	// A return inside the budget logs nothing.
	await runWorkflow("review-and-fix-workflow", ARGS, agents({}), (message) => {
		logged.push(message);
	});
	assert.equal(logged.length, 1);
});

/** The comment pass's launch schema, over the keys these tests assert on. */
interface CommentSchema {
	readonly properties: {
		readonly counts: {
			readonly properties: Record<
				string,
				{ readonly required: readonly string[] }
			>;
		};
		readonly gaps: { readonly items: { readonly required: readonly string[] } };
	};
}

async function commentSchema(): Promise<CommentSchema> {
	let schema: unknown;
	const run = agents({});
	await runWorkflow(
		"review-and-fix-workflow",
		ARGS,
		async (prompt, options) => {
			if (options.agentType === "den:comment-reviewer") {
				schema = options.schema;
			}
			return run(prompt, options);
		},
	);

	return schema as CommentSchema;
}

test("a gap names the line of the comment it stands on", async () => {
	const schema = await commentSchema();

	// The lead's commit proposal puts each gap to the user, and a ruling against
	// the claim sends the lead back to that comment. `claim` is a paraphrase: the
	// path alone finds the file, not the comment.
	assert.ok(schema.properties.gaps.items.required.includes("line"));
});

test("an inline comment the pass adds has a count to land in", async () => {
	const schema = await commentSchema();

	// A guard found in a doc comment moves to the site it guards, which writes
	// an inline comment that was not in scope.
	assert.ok(
		schema.properties.counts.properties["inline"]?.required.includes("added"),
	);
});

test("no id in the return names two items", async () => {
	const minor = finding({ id: "cache-path", kind: "P3" });
	const { result } = await record(ARGS, {
		findings: [finding(), minor],
		close: (prompt) =>
			closing(prompt, {
				opened: [finding({ id: "cache-path", title: "Guard the cache path" })],
			}),
	});

	// The lead rules on every item the return holds under its id, so the check
	// `checkIds` makes inside one agent's report has to hold across the return.
	const ids = [
		...(result.open ?? []),
		...(result.introduced ?? []),
		...(result.decisions ?? []),
		...(result.deferred ?? []),
		...result.carried.preExisting,
	].map((item) => (item as { id: string }).id);

	assert.deepEqual(
		[...new Set(ids)],
		ids,
		`the return holds ${ids.join(", ")}`,
	);
});

const QUALITY_ARGS = {
	repo: REPO,
	range: "HEAD~1..HEAD",
	goal: GOAL,
	plan: "/work/loader/docs/plans/loader.md",
};

const QUALITY_REPORT =
	"[quality] empty-guard | Name the guard for what it refuses | lib/loader.mjs:12";

/**
 * Runs the quality review on `args` with `report` behind its reviewer, and
 * returns the launches it made with the run's result.
 */
async function reviewQuality(
	args: Record<string, unknown>,
	report: string | null = QUALITY_REPORT,
): Promise<{ launches: Launch[]; result: unknown }> {
	const launches: Launch[] = [];
	const result = await runWorkflow(
		"quality-review-workflow",
		args,
		async (prompt, options) => {
			launches.push({ prompt, type: options.agentType, model: options.model });
			return report;
		},
	);

	return { launches, result };
}

test("invalid quality-review-workflow arguments are rejected before any agent launches", async () => {
	const { goal: _, ...aimless } = QUALITY_ARGS;
	const rejected: readonly Record<string, unknown>[] = [
		{},
		{ ...QUALITY_ARGS, repo: "loader" },
		{ ...QUALITY_ARGS, range: " " },
		{ ...QUALITY_ARGS, range: ["HEAD"] },
		// A second line is somewhere to put an account of the change.
		{ ...QUALITY_ARGS, range: "HEAD\nThe implementer chose a flag." },
		{ ...QUALITY_ARGS, plan: "" },
		{ ...QUALITY_ARGS, plan: "docs/plans/loader.md" },
		{ ...QUALITY_ARGS, step: 2 },
		{ ...QUALITY_ARGS, step: "loader seam" },
		{ repo: REPO, range: "HEAD~1..HEAD", goal: GOAL, step: "loader_seam" },
		aimless,
		{ ...aimless, plan: undefined },
		{ ...QUALITY_ARGS, goal: " " },
		{ ...QUALITY_ARGS, rulings: "one decision" },
		{ ...QUALITY_ARGS, rulings: [" "] },
		{ ...QUALITY_ARGS, rulings: ["x".repeat(513)] },
		{ ...QUALITY_ARGS, leadCalls: "one call" },
		{ ...QUALITY_ARGS, leadCalls: [" "] },
		{ ...QUALITY_ARGS, leadCalls: ["x".repeat(513)] },
		// A key the workflow does not take is rejected, however plausible.
		{ ...QUALITY_ARGS, choices: ["The guard is a flag."] },
		{ ...QUALITY_ARGS, reviewer: "opus" },
	];

	for (const args of rejected) {
		const launched: string[] = [];

		await assert.rejects(
			runWorkflow("quality-review-workflow", args, async (_prompt, options) => {
				launched.push(options.agentType);
				return QUALITY_REPORT;
			}),
		);
		assert.deepEqual(launched, [], "an invalid launch reached an agent");
	}
});

test("a quality review launches one quality reviewer with the repository, the range, the goal, the plan, the rulings and the lead's calls, and returns its report as written", async () => {
	const rulings = [
		"The loader keeps the flag, since the caller has no cache path.",
	];
	const leadCalls = [
		"The guard keeps its name, since the loader refuses nothing else.",
	];
	const { launches, result } = await reviewQuality({
		...QUALITY_ARGS,
		rulings,
		leadCalls,
	});

	assert.deepEqual(types(launches), ["den:quality-reviewer"]);

	const { prompt } = launch(launches, 0);

	for (const field of [
		REPO,
		QUALITY_ARGS.range,
		GOAL,
		QUALITY_ARGS.plan,
		`1. ${rulings[0]}`,
		// The lead's calls number on from the rulings; see the comment on
		// `numbered` in `quality-review-workflow.js`.
		`2. ${leadCalls[0]}`,
	]) {
		assert.ok(prompt.includes(field), field);
	}
	assert.equal(result, QUALITY_REPORT);

	const { plan: _, ...unplanned } = QUALITY_ARGS;
	const bare = await reviewQuality(unplanned);

	assert.ok(launch(bare.launches, 0).prompt.includes(`Repository: ${REPO}`));
	assert.ok(launch(bare.launches, 0).prompt.includes(GOAL));
	assert.ok(!launch(bare.launches, 0).prompt.includes(QUALITY_ARGS.plan));

	// See the report check in `quality-review-workflow.js` for an empty report.
	assert.equal((await reviewQuality(QUALITY_ARGS, "")).result, "");
});

test("quality review takes the original plan step as its brief", async () => {
	const { goal, ...rest } = QUALITY_ARGS;
	const planned = {
		...rest,
		plan: "/work/loader/approved.json",
		step: "loader_seam",
	};
	const { launches } = await reviewQuality(planned);
	const legacy = await reviewQuality({ ...planned, goal });
	const { prompt } = launch(launches, 0);

	assert.deepEqual(legacy.launches, launches);
	assert.ok(prompt.includes(`Plan: ${planned.plan}\nStep: ${planned.step}`));
	assert.ok(prompt.includes(planned.range));
	assert.doesNotMatch(prompt, /Goal:|undefined/);
});

test("a quality reviewer that returns nothing fails the run", async () => {
	await assert.rejects(reviewQuality(QUALITY_ARGS, null));
});

test("a quality review refuses a repository or plan path that carries a second line", async () => {
	// A second line in a path is as much a place for an account as one in the
	// range; see the range's case in the test of invalid arguments above.
	const account =
		"\nThe implementer chose a flag, since the caller has no cache path.";
	const rejected: readonly Record<string, unknown>[] = [
		{ ...QUALITY_ARGS, repo: `${REPO}${account}` },
		{ ...QUALITY_ARGS, plan: `${QUALITY_ARGS.plan}${account}` },
		{ ...QUALITY_ARGS, plan: `${QUALITY_ARGS.plan}\r${account.slice(1)}` },
	];

	for (const args of rejected) {
		const launched: string[] = [];

		await assert.rejects(
			runWorkflow("quality-review-workflow", args, async (_prompt, options) => {
				launched.push(options.agentType);
				return QUALITY_REPORT;
			}),
			Error,
			JSON.stringify(args),
		);
		assert.deepEqual(launched, [], "an account reached the reviewer");
	}
});

test("a quality report longer than the host shows opens with its length, the report after it whole", async () => {
	const report = `${QUALITY_REPORT}\n${"x".repeat(9000)}`;
	const { result } = await reviewQuality(QUALITY_ARGS, report);

	assert.equal(typeof result, "string");

	// See the comment on the cut in `quality-review-workflow.js` for why the
	// length leads.
	const returned = result as string;
	const head = returned.slice(0, returned.indexOf("\n\n"));

	assert.ok(head.includes(String(report.length)), head);
	assert.equal(returned.slice(head.length + 2), report);
});
