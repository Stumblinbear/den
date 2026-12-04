# Den

Invoke the lead skill in your project. It records the goal and decisions, briefs
standing implementers, and routes their work to fresh reviewers. Each review
keeps the user's rulings separate from calls the lead made.

Codex installs the skills with the plugin. Register its roles with
`node --experimental-strip-types install-roles.mjs install --user` from the
installed package directory, or use `--project "<project path>"` for a single
trusted project. Start a fresh session after registering roles. Use `/hooks` to
review the instruction-edit audit. In Antigravity, invoke `/lead` after enabling
the plugin.

A bug review records detailed findings on a local diff page. The lead reports
the items that need a decision and links to the page. The run directory holds
the original evidence and the fix and verification reports. The portable review
runner uses Node 22.6 or newer.

[Installation and development guide](https://github.com/Stumblinbear/den)
