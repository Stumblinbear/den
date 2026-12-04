---
name: diff-page
description: >-
  Renders a git diff range as one page file, a collapsible section per file with
  old and new line numbers and coloured lines, prose files word by word and code
  by syntax where difftastic is installed, and sends the file to the user for
  reading away from the terminal. The argument is a git diff range with optional
  `git diff` options and nothing else (revisions, options such as `-W`,
  optionally `-- paths`); omit the range for the working tree against HEAD.
  ALWAYS invoke this skill when the user asks to see, read or review a diff from
  a phone or another device, or asks for a change as a page. Do not paste the
  diff or publish it as an artifact directly; use this skill first.
---
# A diff as a page

From the project being reviewed, run the bundled script with Node 22.6 or newer:

`node --experimental-strip-types "<this skill directory>/../../scripts/diff-page.mts" --workspace-page "<skill arguments>"`

Resolve the script from this SKILL.md. Pass the user’s entire argument as one
argument. Return the generated HTML path as a clickable local link with the
counts printed by the script. If the diff is empty or the script reports a
problem, give the user the script's message.

The page ignores changes to whitespace, as `git diff -w` does. When the argument
carries one of git's whitespace options, that option replaces the default. To
show whitespace changes, pass `--ignore-cr-at-eol`, which replaces the default
and hides only a carriage return at the end of a line.

Write an option's value in the same word as the option, as in `-U5` or
`--diff-filter=M`. Before `--`, a word that doesn't start with `-` is read as a
revision, so the `5` in `-U 5` would be taken for one. Write a pathspec as git
takes it, such as `:(exclude)docs`, without shell escapes. No shell reads the
argument, so quotes around a word are removed, but a backslash stays in the word
and reaches git.

When `difft` (difftastic) is on PATH, a changed code file is diffed by syntax.
These keep the line diff:

- a file added or deleted whole;
- a file difftastic can't parse;
- every file, when the argument carries an option that changes how the line diff
  compares lines or groups them into hunks, such as a whitespace option, `-W` or
  a diff algorithm, since difftastic has nothing that matches it.

`-U` sets the number of context lines in both kinds of diff.
