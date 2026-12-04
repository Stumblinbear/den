import { createHash, randomUUID } from "node:crypto";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import process from "node:process";
import { isDeepStrictEqual } from "node:util";
import { writeReviewPage } from "./review-page.mjs";
import { validateReply } from "./review-schema.mjs";

const workflows = new Set(["quality-review", "review-and-fix"]);
const usage =
	"review.mjs start <quality-review|review-and-fix> <args.json> | next <run> | submit <run> <request-id> <reply.json>";
const triage =
	"Invoke Den’s triage skill afresh for this review return, even if it is clean and the skill is already in context.";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const payload = (path) => readJson(path === "-" ? 0 : path);
const digest = (data) => createHash("sha256").update(data).digest("hex");

function workflowModule(kind) {
	if (!workflows.has(kind)) throw new Error(`Unknown review workflow: ${kind}`);
	return new URL(`./workflows/${kind}.mjs`, import.meta.url);
}

function entryAt(path) {
	try {
		return readJson(path);
	} catch (error) {
		if (error.code === "ENOENT") return undefined;
		throw error;
	}
}

// A complete response becomes visible in one operation. Competing submissions
// cannot replace an accepted answer; retrying that same answer is harmless.
function publish(path, value) {
	const slot = dirname(path);
	const temp = mkdtempSync(`${slot}.`);
	try {
		writeFileSync(join(temp, basename(path)), JSON.stringify(value, null, 2), {
			flag: "wx",
			mode: 0o600,
		});
		// Renaming onto a nonempty directory fails on both Windows and POSIX.
		renameSync(temp, slot);
	} catch (error) {
		const existing = entryAt(path);
		if (existing === undefined) throw error;
		if (!isDeepStrictEqual(existing, value)) {
			throw new Error(`A different response already occupies ${path}`);
		}
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}

class NextAgent {
	constructor(request) {
		this.request = request;
	}
}

function findingSummary({ id, kind, title, path, line, verdict }) {
	return { id, kind, title, path, line, ...(verdict ? { verdict } : {}) };
}

// Findings stay intact on disk and in briefs to downstream agents. The lead
// sees the index alongside the tasks, choices and unanswered questions it owns.
function resultSummary(kind, result) {
	if (kind === "quality-review") {
		if (!result) return { findings: [] };
		const headings = result
			.split(/\r?\n/)
			.filter((line) => /^\[(quality|decision)\]/.test(line));
		return headings.length ? { findings: headings } : { report: result };
	}
	const summary = { ...result, carried: { ...result.carried } };
	for (const key of ["open", "introduced", "decisions", "deferred"]) {
		if (result[key]) summary[key] = result[key].map(findingSummary);
	}
	summary.carried.preExisting = result.carried.preExisting.map(findingSummary);
	return summary;
}

async function advance(dir, submitted) {
	const state = readJson(join(dir, "run.json"));
	const module = workflowModule(state.kind);
	if (digest(readFileSync(module)) !== state.workflowHash) {
		throw new Error(
			"The installed workflow changed since this run started. Restore that version to resume.",
		);
	}
	const { run } = await import(module);
	let calls = 0;
	let matched = false;
	let proposed;
	let findings;
	const agent = async (brief, options) => {
		const position = ++calls;
		const id = digest(JSON.stringify([state.id, position, brief, options]));
		const path = join(dir, `reply-${position}`, "response.json");
		const entry = entryAt(path);
		if (entry && entry.id !== id)
			throw new Error(
				`The saved response at stage ${position} belongs to a different brief`,
			);
		let reply;
		if (submitted?.id === id) {
			matched = true;
			reply = submitted.reply;
			if (entry && !isDeepStrictEqual(entry.reply, reply))
				throw new Error("This request already has a different response");
			if (!entry) proposed = { path, value: { id, reply } };
		} else if (entry) {
			reply = entry.reply;
		} else {
			const format = options.schema
				? `Return one JSON object matching this schema:\n${JSON.stringify(options.schema)}`
				: "Return your report as plain text. An empty report means no findings.";
			throw new NextAgent({
				id,
				agent_type: options.agentType.replace(/^den:/, "den-"),
				message: `${brief}\n\n${format}`,
			});
		}
		validateReply(reply, options.schema ?? { type: "string" });
		if (options.label === "review") findings = reply.findings;
		return structuredClone(reply);
	};

	let result;
	let request;
	try {
		result = await run(
			state.args,
			agent,
			(tasks) => Promise.all(tasks.map((task) => task())),
			() => {},
			() => {},
		);
	} catch (error) {
		if (!(error instanceof NextAgent)) throw error;
		request = error.request;
	}
	if (submitted && !matched)
		throw new Error(
			"The submitted request ID does not belong to this run or pending stage.",
		);
	// The workflow performs its own cross-field checks (e.g. verdicts cover
	// the expected findings). Commit the answer only once those checks pass.
	if (proposed) publish(proposed.path, proposed.value);
	const output = { run: dir };
	if (findings !== undefined)
		output.findingsPage = await writeReviewPage(dir, state.args, findings);
	if (request) return { ...output, request };
	const fullResult = join(dir, "result", "result.json");
	publish(fullResult, result);
	return {
		...output,
		result: resultSummary(state.kind, result),
		fullResult,
		triage,
	};
}

async function main(argv) {
	const [command, ...args] = argv;
	if (command === "start" && args.length === 2) {
		const [kind, input] = args;
		const module = workflowModule(kind);
		const options = payload(input);
		if (kind === "review-and-fix") {
			if (
				Object.hasOwn(options, "reviewer") &&
				options.reviewer !== "role-default"
			)
				throw new Error(
					"The installed standing role selects its own model. Omit the reviewer option.",
				);
			options.reviewer = "role-default";
		}
		// A Windows sandbox can give each shell invocation a different,
		// short-lived temp directory. Resume from the shared workspace.
		const sessions = resolve(".local", "den-reviews");
		mkdirSync(sessions, { recursive: true });
		const dir = mkdtempSync(join(sessions, "run-"));
		writeFileSync(join(dir, ".gitignore"), "*\n");
		writeFileSync(
			join(dir, "run.json"),
			JSON.stringify({
				id: randomUUID(),
				kind,
				args: options,
				workflowHash: digest(readFileSync(module)),
			}),
			{ flag: "wx", mode: 0o600 },
		);
		return advance(dir);
	}
	if (command === "next" && args.length === 1) return advance(resolve(args[0]));
	if (command === "submit" && args.length === 3) {
		return advance(resolve(args[0]), { id: args[1], reply: payload(args[2]) });
	}
	throw new Error(usage);
}

try {
	console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2));
} catch (error) {
	console.error(`Review incomplete: ${error.message}`);
	process.exitCode = 1;
}
