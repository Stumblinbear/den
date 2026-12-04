import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import YAML from "yaml";
import { rulesyncBinary } from "./rulesync.mjs";

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== "--check"))
	throw new Error("Usage: node scripts/build.mjs [--check]");
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const den = join(root, "src/den");
const targets = {
	claude: "claudecode-plugin",
	codex: "codexcli",
	antigravity: "antigravity-plugin",
};
const manifest = JSON.parse(
	readFileSync(join(den, ".claude-plugin/plugin.json"), "utf8"),
);
const binary = await rulesyncBinary(join(root, "node_modules/.cache/den"));
const templates = Handlebars.create();
const partials = join(den, "partials");
if (existsSync(partials)) {
	for (const file of readdirSync(partials)) {
		templates.registerPartial(
			basename(file, ".hbs"),
			readFileSync(join(partials, file), "utf8"),
		);
	}
}
const roles = readdirSync(join(den, "agents")).map(
	(file) => file.split(".")[0],
);
const rolePattern = new RegExp(
	`den:(${roles.sort((a, b) => b.length - a.length).join("|")})(?![\\w-])`,
	"g",
);
const skillNames = readdirSync(join(den, "skills"));
const skillPattern = new RegExp(
	`/?den:(${skillNames.join("|")})(?![\\w-])`,
	"g",
);
function hostNames(text, host) {
	const mapped = text.replace(rolePattern, "den-$1");
	return host === "antigravity" ? mapped.replace(skillPattern, "/$1") : mapped;
}
const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
function write(path, data) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, data);
}
function prompt(source, dest, host, agent) {
	const claude = host === "claude";
	let raw = read(source);
	if (source.endsWith(".hbs")) {
		raw = templates.compile(raw, { strict: true, noEscape: true })({
			claude,
			codex: host === "codex",
			antigravity: host === "antigravity",
			instructions: claude ? "CLAUDE.md" : "instruction files",
		});
	}
	const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
	if (!match) throw new Error(`Missing frontmatter in ${source}`);
	const {
		name,
		description,
		codexcli,
		"antigravity-plugin": antigravity,
		...metadata
	} = YAML.parse(match[1]);
	let body = match[2];
	const common = {
		name: agent && !claude ? `den-${name}` : name,
		description:
			host === "antigravity" && antigravity?.description
				? antigravity.description
				: description,
		targets: ["*"],
		claudecode: metadata,
	};
	if (!claude) {
		body = hostNames(body, host);
		if (agent) {
			if (metadata.skills?.length)
				body = `Load the Den skills ${metadata.skills.join(", ")} before starting.\n\n${body}`;
			const edits = /\b(Edit|Write)\b/.test(metadata.tools ?? "");
			common.codexcli = {
				sandbox_mode: edits ? "workspace-write" : "read-only",
			};
			if (metadata.effort)
				common.codexcli.model_reasoning_effort = metadata.effort;
			common["antigravity-plugin"] = {
				mainAgent: false,
				commandExecutionPolicy: "sandbox",
				tools: [
					...new Set(
						(metadata.tools ?? "").split(/,\s*/).flatMap(
							(name) =>
								({
									Read: ["read_file"],
									Grep: ["run_command"],
									Glob: ["run_command"],
									Bash: ["run_command"],
									Edit: ["edit_file"],
									Write: ["write_file"],
									WebSearch: ["search_web"],
									WebFetch: ["run_command"],
									SendMessage: ["send_message"],
								})[name] ?? [],
						),
					),
				],
				...(metadata.skills?.length
					? { skills: metadata.skills.map((name) => "skills/" + name) }
					: {}),
			};
		} else {
			if (metadata.when_to_use)
				common.description += " " + metadata.when_to_use;
			common.description = hostNames(common.description, host);
			if (metadata["disable-model-invocation"]) {
				common.codexcli = { policy: { allow_implicit_invocation: false } };
				common["antigravity-ide"] = { "disable-model-invocation": true };
			}
		}
	}
	if (codexcli) common.codexcli = { ...common.codexcli, ...codexcli };
	if (antigravity)
		common["antigravity-plugin"] = {
			...common["antigravity-plugin"],
			...antigravity,
		};
	write(dest, `---\n${YAML.stringify(common, { lineWidth: 0 })}---\n${body}`);
}
function packageFiles(source, output, filter) {
	cpSync(source, output, {
		recursive: true,
		filter: (path) => filter(relative(source, path)),
	});
}
function prepareInputs(host, input) {
	for (const entry of readdirSync(join(den, "agents"))) {
		const name = entry.split(".")[0];
		if (host !== "claude" && name === "implementer-haiku") continue;
		if (
			host === "antigravity" &&
			["implementer-low", "implementer-high"].includes(name)
		)
			continue;
		prompt(
			join(den, "agents", entry),
			join(
				input,
				"subagents",
				host === "claude" ? name + ".md" : "den-" + name + ".md",
			),
			host,
			true,
		);
	}
	for (const name of readdirSync(join(den, "skills"))) {
		if (host !== "claude" && ["autonomy-start", "autonomy-stop"].includes(name))
			continue;
		const source = join(den, "skills", name),
			dest = join(input, "skills", name);
		packageFiles(source, dest, (path) => !/^SKILL\.md(?:\.hbs)?$/.test(path));
		const file = existsSync(join(source, "SKILL.md.hbs"))
			? "SKILL.md.hbs"
			: "SKILL.md";
		prompt(join(source, file), join(dest, "SKILL.md"), host, false);
	}
}
const packageEntries = new Set([
	".claude-plugin",
	"hooks",
	"lib",
	"scripts",
	"workflows",
	"agents",
	"skills",
	"commands",
	"package.json",
	"package-lock.json",
	"README.md",
	"CHANGELOG.md",
	"LICENSE",
	"LICENSE-APACHE",
	"LICENSE-MIT",
]);
function runtimeEntry(path) {
	return !path || packageEntries.has(path.split(/[\\/]/)[0]);
}
function buildDen(host, temp, dist) {
	const input = join(temp, "inputs", host),
		output = join(dist, host, "den");
	prepareInputs(host, input);
	mkdirSync(output, { recursive: true });
	if (host === "claude") {
		packageFiles(
			den,
			output,
			(path) =>
				runtimeEntry(path) &&
				![
					"tests",
					"node_modules",
					"agents",
					"skills",
					"hosts",
					"partials",
				].includes(path.split(/[\\/]/)[0]),
		);
	} else {
		write(
			join(
				output,
				host === "codex" ? ".codex-plugin/plugin.json" : "plugin.json",
			),
			JSON.stringify(
				{
					name: manifest.name,
					version: manifest.version,
					description:
						"Den engineering skills, standing agents, and gated reviews.",
					...(host === "codex" ? { skills: "./skills/" } : {}),
				},
				null,
				2,
			) + "\n",
		);
		for (const dir of ["scripts", "lib"])
			packageFiles(
				join(den, dir),
				join(output, dir),
				(p) => !p.toLowerCase().includes("autonomy"),
			);
		for (const scope of ["portable", host]) {
			const assets = join(den, "hosts", scope);
			if (existsSync(assets)) cpSync(assets, output, { recursive: true });
		}
		for (const name of ["quality-review", "review-and-fix"]) {
			const source = read(join(den, "workflows", name + "-workflow.js"));
			const body = source.replace(/^export const meta = /m, "const meta = ");
			write(
				join(output, "scripts/workflows", name + ".mjs"),
				"export async function run(args, agent, parallel, phase, log) {\n" +
					body +
					"\n}\n",
			);
		}
	}
	const generated = host === "codex" ? join(temp, "project") : output;
	mkdirSync(generated, { recursive: true });
	execFileSync(
		binary,
		[
			"generate",
			"--targets",
			targets[host],
			"--features",
			"skills,subagents",
			"--input-roots",
			input,
			"--output-roots",
			generated,
		],
		{ cwd: temp, stdio: "pipe" },
	);
	if (host === "codex") {
		cpSync(join(generated, ".agents/skills"), join(output, "skills"), {
			recursive: true,
		});
		cpSync(join(generated, ".codex/agents"), join(output, "agents"), {
			recursive: true,
		});
	}
	for (const [srcDir, destDir, suffix] of [
		["skills", "skills", ""],
		["subagents", "agents", host === "codex" ? ".toml" : ".md"],
	]) {
		for (const file of readdirSync(join(input, srcDir))) {
			const expected = suffix
				? file.replace(/\.md$/, suffix)
				: join(file, "SKILL.md");
			if (!existsSync(join(output, destDir, expected)))
				throw new Error(`Missing ${host}/${destDir}/${expected}`);
		}
	}
}
function inventory(dir, base = dir) {
	const files = {};
	for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
		a.name.localeCompare(b.name),
	)) {
		const path = join(dir, item.name);
		if (item.isDirectory()) Object.assign(files, inventory(path, base));
		else
			files[relative(base, path)] = createHash("sha256")
				.update(readFileSync(path))
				.digest("hex");
	}
	return files;
}
let keepPrevious = false;
const temp = mkdtempSync(join(root, ".den-build-"));
try {
	const next = join(temp, "dist"),
		dist = join(root, "dist");
	for (const host of Object.keys(targets)) buildDen(host, temp, next);
	for (const plugin of readdirSync(join(root, "src"))) {
		if (plugin !== "den")
			packageFiles(
				join(root, "src", plugin),
				join(next, "claude", plugin),
				runtimeEntry,
			);
	}
	if (args[0] === "--check") {
		const want = inventory(next),
			actual = existsSync(dist) ? inventory(dist) : {};
		const drift = [
			...new Set([...Object.keys(want), ...Object.keys(actual)]),
		].filter((p) => want[p] !== actual[p]);
		if (drift.length)
			throw new Error(
				"Run npm run build. Distribution drift: " +
					drift.slice(0, 10).join(", "),
			);
	} else {
		const previous = join(temp, "previous");
		if (existsSync(dist)) renameSync(dist, previous);
		try {
			renameSync(next, dist);
		} catch (error) {
			if (existsSync(previous)) {
				keepPrevious = true;
				try {
					renameSync(previous, dist);
				} catch (cause) {
					throw new Error(
						`Could not restore the previous distribution. It is preserved at ${previous}`,
						{ cause },
					);
				}
				keepPrevious = false;
			}
			throw error;
		}
	}
} finally {
	if (!keepPrevious) rmSync(temp, { recursive: true, force: true });
}
