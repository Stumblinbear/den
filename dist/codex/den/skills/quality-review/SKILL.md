---
name: quality-review
description: >-
  How the quality-review-workflow workflow is launched on a change. ALWAYS
  invoke this skill when a change that adds names, types or mechanisms is in the
  working tree and the report of whatever built it is triaged, before
  review-and-fix runs on it. Do not launch den-quality-reviewer directly; use
  this skill first.
---
# Quality review

Run the quality review before review-and-fix. It finds a wrong shape or a
performance problem while the code is still cheap to change, and review-and-fix
then reviews the code in the shape it will ship in. Rule on the quality review's
findings and get the ones you take fixed, then run review-and-fix.

The workflow launches one `den-quality-reviewer` on a git diff range and returns
its report. The reviewer is given the arguments below and nothing else from you.
Give the reviewer the scope and any earlier decisions on findings. Leave the
implementer's account of the change out of the handoff. The reviewer needs to
form its own judgment from the diff and the plan.

Run the following script from the project with the arguments below as JSON.
Use `-` to read JSON from standard input, or keep the arguments and replies in a
Git-ignored location. Resolve the script relative to this installed skill:

```
node "<skill directory>/../../scripts/review.mjs" start quality-review "<args.json>"
```

For each request returned, launch its named standing role in a fresh context.
Use the requested `agent_type`. Select a fresh context explicitly when the
spawn tool offers a context option (`fork_turns: "none"` on Codex Desktop).
Send the generated message verbatim. Save its response as JSON (a JSON string
for a text-only role). Submit it with the returned run directory and request ID:

```
node "<skill directory>/../../scripts/review.mjs" submit "<run>" "<request ID>" "<response.json>"
```

Run subsequent calls from the same writable checkout. Continue until the runner
returns a result, then invoke Den’s triage skill.
Show the linked findings page and summarize only items needing a ruling. If a
role is unavailable or returns an invalid report, report the incomplete run.
`next "<run>"` retrieves the pending request or completed result after a pause. If that request already has a running agent, wait for its reply.

| Argument | Value |
| --- | --- |
| `repo` | Required. The absolute path of the repository the change is in. |
| `range` | Required. The git diff range the change spans, on one line: `--cached HEAD` for the working tree once its changes are staged, `HEAD~1..HEAD` for the last commit. |
| `goal` | Omit for a named step of a Den JSON plan. The agents read the original brief with `den:plan-step`. For every other change, give the goal in the user's words. |
| `plan` | The absolute path to the Den JSON plan or other written brief, when one exists. |
| `step` | For a Den plan step, give its exact ID alongside `plan` so the review covers that assignment even when other steps are also in progress. Omit for other written briefs. |
| `rulings` | Include only decisions the user made about findings from an earlier review of this change. In one sentence of at most 400 characters, identify the finding, what the user chose, and the reason they gave, if any. For example: “For the missing-timeout finding, keep the default so users can omit this setting.” Leave out claims such as “every caller handles the default.” The reviewer will check the callers. |
| `leadCalls` | Use the same format for decisions you made as lead. Keep them separate from the user’s rulings. |

A key that isn't in this table fails the launch.

## The return

When the run throws, the review didn't happen or didn't finish, and the error
message names the cause. Otherwise the run returns the reviewer's report exactly
as the reviewer wrote it. Each finding starts with a `[quality]` or `[decision]`
line that gives its id, its title and a `path:line`, and the costliest findings
come first. An empty return means the reviewer found nothing.
