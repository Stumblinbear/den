import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";

type Hook = (event: Record<string, unknown>) => string;

function fixture(t: TestContext, host: "codex" | "antigravity"): Hook {
	const dir = mkdtempSync(join(tmpdir(), "den hook test "));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const plugin = join(dir, "installed plugin");
	const workspace = join(dir, "project");
	mkdirSync(workspace);
	for (const overlay of ["portable", host]) {
		const files = fileURLToPath(
			new URL(`../hosts/${overlay}/hooks/`, import.meta.url),
		);
		cpSync(files, join(plugin, "hooks"), { recursive: true });
	}
	const codex = host === "codex";
	const config = codex ? "codex/hooks/hooks.json" : "antigravity/hooks.json";
	const raw = readFileSync(
		new URL(`../hosts/${config}`, import.meta.url),
		"utf8",
	);
	const windows = process.platform === "win32";
	const command = codex
		? JSON.parse(raw).hooks.PreToolUse[0].hooks[0][
				windows ? "commandWindows" : "command"
			]
		: JSON.parse(raw)["den-reminders"].PreInvocation[0].command;

	return (event) => {
		const data = {
			session_id: "parent",
			conversationId: "parent",
			artifactDirectoryPath: dir,
			...event,
		};
		const result = spawnSync(
			windows ? "cmd.exe" : "/bin/sh",
			windows ? ["/C", `"${command}"`] : ["-c", command],
			{
				cwd: codex ? workspace : plugin,
				env: {
					...process.env,
					PLUGIN_ROOT: plugin,
					PLUGIN_DATA: join(dir, "data"),
				},
				windowsVerbatimArguments: windows,
				encoding: "utf8",
				input: JSON.stringify(data),
			},
		);
		assert.equal(result.error, undefined);
		assert.equal(result.status, 0, result.stderr);
		assert.equal(result.stderr, "");
		return result.stdout.trim();
	};
}

test("Codex registers only the instruction-edit audit", (t) => {
	const manifest = JSON.parse(
		readFileSync(
			new URL("../hosts/codex/hooks/hooks.json", import.meta.url),
			"utf8",
		),
	);
	assert.deepEqual(Object.keys(manifest.hooks), ["PreToolUse"]);
	const run = fixture(t, "codex");
	const patch = (command: string) =>
		run({
			hook_event_name: "PreToolUse",
			tool_name: "apply_patch",
			tool_input: { command },
		});
	assert.match(
		patch("*** Update File: README.md\n*** Move to: rules/instructions.md"),
		/writing-for-agents/,
	);
	assert.equal(
		patch(
			"*** Update File: index.mjs\n+const fixture = 'skills/test/SKILL.md'",
		),
		"",
	);
});

test("Antigravity audits instruction edits in the editing conversation", (t) => {
	const run = fixture(t, "antigravity");
	const next = { hookEventName: "PreInvocation" };
	assert.equal(
		run({
			hookEventName: "PostToolUse",
			toolCall: {
				name: "edit_file",
				args: { Path: "C:\\repo\\.codex\\agents\\role.toml" },
			},
		}),
		"{}",
	);
	assert.equal(run({ ...next, conversationId: "child" }), "{}");
	assert.match(run(next), /writing-for-agents/);
	assert.equal(run(next), "{}");
});
