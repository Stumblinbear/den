# den

Den runs on Claude Code, Codex, and Antigravity. The Claude marketplace also
ships context-budget and model-prompts. Each plugin has its own version,
changelog and release tag.

- [`den`](src/den): the lead asks before launching an implementer, triages its
  report, and sends the change to a fresh reviewer. Needs Node 22.6 or newer.
- [`context-budget`](src/context-budget): gets the agent recommending `/compact`
  before auto-compact picks the moment itself, and guards against resuming a
  large or cold subagent. Needs Node 22.6 or newer, and a configuration file
  before it does anything.
- [`model-prompts`](src/model-prompts): injects the prompts you have written for
  a model whenever that model becomes the one in use. Needs Node 22.6 or newer,
  and a configuration file before it does anything.

Each plugin's README covers what it does on your machine, how to configure it,
and how to troubleshoot it.

## Install

### Claude Code

In Claude Code:

```
/plugin marketplace add stumblinbear/den
/plugin install den@den
/plugin install context-budget@den
/plugin install model-prompts@den
```

Install only the ones you want. Run `/reload-plugins` if the install summary
asks for it.

### Codex

From this checkout, register the marketplace and install the plugin:

```sh
codex plugin marketplace add .
codex plugin add den@den
node --experimental-strip-types dist/codex/den/install-roles.mjs install --user
```

Codex loads skills from the plugin and standing roles from its agents directory.
To keep the roles in one trusted project, use
`install --project "<project path>"` instead. The installer uses the `den-`
prefix and checks ownership before it updates a role. Use `remove` with the same
scope to remove Den's roles.

To try a local edit, run `npm run build`, then repeat `codex plugin add den@den`
and the role installation command. Codex recopies the package even at the same
version. Start a fresh chat to load the update.

Start a fresh session in your project and select the Den `lead` skill. Give it a
change you want made. It should propose an implementer, wait for your approval
and send the resulting change to a fresh reviewer. A bug review with findings
produces an annotated local diff. Quality review and review-and-fix can resume
from their run directory after an interruption.

In headless Codex, enable `multi_agent_v2` if the session has no collaboration
tools. The CLI accepts `--enable multi_agent_v2`, or set `multi_agent_v2 = true`
in the `[features]` section of your configuration. Open `/hooks` in Codex,
approve Den's instruction-edit audit if you want reminders when editing agent
instructions. The lead invokes triage on every implementer report. Use a trusted
project for project-scoped roles.

### Antigravity

```sh
agy plugin install ./dist/antigravity/den
agy plugin list --json
```

Open a project and invoke `/lead`. Review roles inherit the project workspace in
a fresh agent context. Both Codex and Antigravity use the model configured for
each standing role. Claude also provides its advisor and autonomy mode.

## Repository structure

- `src/<name>/`: one plugin, with its own manifest, changelog, README,
  dependencies and tests. `hooks/` holds `hooks.json`, the entry points it runs
  and the example configuration; `lib/` holds the plugin's own modules, and
  `lib/shared/` the copy of the sources below. What Claude Code installs imports
  nothing from outside the plugin directory; only the tests reach out, to the
  shared harness.
- `dist/<host>/<plugin>/`: the packages the marketplaces install. Edit `src/`,
  then run `npm run build`. The generated files are tracked so a checkout works
  as an install source.
- `src/den/hosts/`: runtime integrations for an individual harness, with
  `portable/` for the review runner shared by Codex and Antigravity.
- `lib/`: the sources every plugin shares, including the launcher that picks an
  interpreter, the reader for what Claude Code writes on a hook's stdin, and the
  configuration loader. Each plugin carries a committed copy under its own
  `lib/shared/`.
- `scripts/`: the copy that keeps those in step, the script that writes the
  effort variants of den's implementer, and the root install step that points
  git at the tracked hooks and installs each plugin's dependencies.
- `tests/`: the shared test harness, and the tests that belong to no single
  plugin.
- `.githooks/`: the pre-commit check.
- `.github/`: the validate and release workflows, and the release script.
- `.claude-plugin/marketplace.json`: the marketplace manifest. A new plugin is
  listed here, in `scripts/plugin-lib.mts`, and in the release workflow's
  `plugin` input.

## Developing

```sh
npm install        # tooling, the git hook path, and each plugin's dependencies
npm run build      # generate the installable packages
npm run check      # lint, type check and verify generated files
npm run fix        # biome check --write
npm run plugin-lib # copy lib/ into every plugin that takes it
npm test           # the root tests, then every plugin's
npm run agent-variants             # write den's implementer-low and -high
npm run plugin-refresh -- <plugin> # copy the checkout over the installed copy
```

The first build downloads the pinned Rulesync executable for the host and checks
its release SHA-256. Later builds use the verified copy under
`node_modules/.cache/den/`. Package users need no generator. Plain Markdown
passes through; use a `.md.hbs` source for instructions that vary by host. A
role can put Codex-specific settings such as `model_reasoning_effort` under
`codexcli` or Antigravity settings under `antigravity-plugin` in frontmatter. A
portable role inherits the host model unless it specifies one.

An installed plugin is a copy under Claude Code's plugin cache, keyed by
version, so an edit reaches it only by being copied there:
`claude plugin update` does nothing while the version stands, and
`claude plugin uninstall` deletes the plugin's data directory with your
configuration in it. Run the refresh script, then `/reload-plugins`.

The toolchain wants **Node 22.6 or newer**, and CI runs the tests on that floor
as well as on the current release, under both bun and Node.

After editing anything in `lib/`, run `npm run plugin-lib`. `npm run check`
fails and names any copy that has drifted, and any file in a plugin's
`lib/shared/` that nothing puts there.

den's `implementer-low` and `implementer-high` agents are
`src/den/agents/implementer.md` with the name, the effort level and the
description's closing clause changed, since an agent definition sets one effort
level and can include nothing. After editing `implementer.md`, run
`npm run agent-variants`. `npm run check` fails and names a variant that has
drifted, and an `implementer-*.md` the script does not write.

`npm install` also points `core.hooksPath` at `.githooks`, so `git commit` runs
`biome check --staged`, `tsc --noEmit` and the two copy checks before it lands.
The hook only checks. Fix a failure with `npm run fix`, `npm run plugin-lib` or
`npm run agent-variants` and stage the result. Two things to know about it:

- `--staged` checks the on-disk content of every staged file, so a partially
  staged file is judged by what is in the working tree, not by what is about to
  be committed.
- A GUI git client that runs hooks without `node` on `PATH` fails the hook with
  a message saying so. Commit from a shell that has it.

Biome runs its recommended preset plus a few rules chosen one at a time;
`biome.jsonc` carries the reason for each beside it.

## Releasing

Releases are cut by the `Release` GitHub Actions workflow. Nothing is bumped or
tagged by hand. The `version` field in `plugin.json` is the update trigger for
installed users, so work on `master` freely and release deliberately. The
workflow releases one plugin per run.

1. Add each notable change to the `Unreleased` section of that plugin's
   `src/<plugin>/CHANGELOG.md` as you go. The workflow refuses to release an
   empty section.
2. Run the workflow from the Actions tab, picking the plugin from the dropdown
   and typing the version to release.
3. The workflow validates `master`, runs `.github/scripts/prepare-release.mts`
   to bump that plugin's `plugin.json` and date its changelog section, validates
   the result again, and only then pushes `Release <plugin> x.y.z` to `master`,
   pushes the `<plugin>--vx.y.z` tag, and publishes a GitHub release with that
   section as its notes. A failure at any check leaves `master` and the tags
   untouched. If a run fails after the push, rerun it with `version` set to that
   same version: the script recognizes the bump is already in place, and the
   remaining steps skip whatever already exists.
4. On an installed machine, `/plugin marketplace update den` then
   `/plugin update <plugin>@den` picks it up.

## Contributing

Changes go through `npm run check` and `npm test`, and every notable one is
added to the `Unreleased` section of the plugin's changelog.

## License

Licensed under either of the Apache License, Version 2.0 (`LICENSE-APACHE`) or
the MIT license (`LICENSE-MIT`), at your option. A contribution you submit for
inclusion is licensed the same way, without further terms.
