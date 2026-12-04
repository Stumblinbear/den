import { createHash, randomUUID } from "node:crypto";
import {
	constants,
	copyFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { underLock } from "./lib/shared/file-lock.mts";

const usage =
	"node --experimental-strip-types install-roles.mjs <install|remove> <--user|--project DIRECTORY>";
const filename = /^den-[a-z0-9]+(?:-[a-z0-9]+)*\.toml$/;
const stamp = "# Installed by Den: ";
const hash = (text) => createHash("sha256").update(text).digest("hex");

function argumentsOf(args) {
	const [action, scope, project] = args;
	if (!["install", "remove"].includes(action)) throw new Error(usage);
	if (scope === "--user" && args.length === 2) {
		// biome-ignore lint/style/noProcessEnv: respect the active Codex profile.
		const codex = process.env.CODEX_HOME || join(homedir(), ".codex");
		return { action, directory: join(resolve(codex), "agents") };
	}
	if (scope === "--project" && project && args.length === 3) {
		if (!statSync(project).isDirectory())
			throw new Error(`Not a project directory: ${project}`);
		return { action, directory: resolve(project, ".codex", "agents") };
	}
	throw new Error(usage);
}

function packageRoles() {
	const directory = fileURLToPath(new URL("./agents/", import.meta.url));
	const roles = new Map();
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		if (!entry.isFile() || !filename.test(entry.name))
			throw new Error(`Unexpected packaged role: ${entry.name}`);
		const body = readFileSync(join(directory, entry.name), "utf8").replaceAll(
			"\r\n",
			"\n",
		);
		const name = entry.name.slice(0, -5);
		if (!body.startsWith(`name = "${name}"\n`))
			throw new Error(`Invalid role name in ${entry.name}`);
		roles.set(entry.name, `${stamp}${entry.name} ${hash(body)}\n${body}`);
	}
	if (roles.size === 0) throw new Error(`No packaged roles in ${directory}`);
	return roles;
}

function localRole(path, name) {
	const stat = lstatSync(path, { throwIfNoEntry: false });
	if (!stat) return { kind: "missing" };
	if (!stat.isFile()) return { kind: "foreign" };
	const content = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
	const end = content.indexOf("\n");
	const marker = content.slice(0, end);
	if (end < 0 || !marker.startsWith(stamp)) return { kind: "foreign" };
	const expected = `${stamp}${name} ${hash(content.slice(end + 1))}`;
	return marker === expected
		? { kind: "owned", content }
		: { kind: "modified" };
}

function synchronize(action, directory) {
	const wanted = action === "install" ? packageRoles() : new Map();
	const names = new Set([
		...wanted.keys(),
		...readdirSync(directory).filter((name) => filename.test(name)),
	]);
	const changes = [];
	for (const name of names) {
		const path = join(directory, name);
		const previous = localRole(path, name);
		const content = wanted.get(name);
		if (
			previous.kind === "modified" ||
			(previous.kind === "foreign" && content !== undefined)
		) {
			throw new Error(
				`Preserved ${path}. Move the existing definition aside before retrying.`,
			);
		}
		if (previous.kind === "foreign" || previous.content === content) continue;
		changes.push({ path, name, previous, content });
	}
	for (const { path, name, previous, content } of changes) {
		const current = localRole(path, name);
		if (
			current.kind !== previous.kind ||
			current.content !== previous.content
		) {
			throw new Error(`Role changed during installation: ${path}`);
		}
		if (content === undefined) {
			rmSync(path);
			continue;
		}
		const temp = join(directory, `.den-role-${randomUUID()}.tmp`);
		try {
			writeFileSync(temp, content, { flag: "wx", mode: 0o644 });
			if (previous.kind === "missing")
				copyFileSync(temp, path, constants.COPYFILE_EXCL);
			else renameSync(temp, path);
		} finally {
			rmSync(temp, { force: true });
		}
	}
	return changes.length;
}

try {
	const { action, directory } = argumentsOf(process.argv.slice(2));
	if (action === "remove" && !existsSync(directory)) {
		console.log(`No roles installed at ${directory}.`);
	} else {
		mkdirSync(directory, { recursive: true });
		const locked = underLock(join(dirname(directory), ".den-roles.lock"), () =>
			synchronize(action, directory),
		);
		if (!locked.held)
			throw new Error(
				"Another Den role installation is running. Retry when it finishes.",
			);
		console.log(`${directory}: ${locked.result} role file(s) changed.`);
	}
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
