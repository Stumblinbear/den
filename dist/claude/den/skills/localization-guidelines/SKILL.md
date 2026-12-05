---
name: localization-guidelines
description: >-
  Researches a target locale's native register, UI conventions, common
  translationese traps, typography, and external domain terminology for a
  project, and records them in a project localization guide for future
  localizers and reviewers.
when_to_use: >-
  ALWAYS invoke this skill when starting localization for a project, adding a
  new target locale, or updating a project's localization guide before
  translating or reviewing a locale whose conventions are undocumented.
user-invocable: false
---
# Localization guidelines

## Research native peers and critiques for this genre and locale

Start from what the project is (its genre, audience, and UI surfaces) rather
than from source strings. Research how natively authored products of the same
kind write in the target locale: platform and publisher style guides, native
apps or games in the same genre, and target-language localization guides or
native-speaker critiques of what reads as machine-translated in that locale and
genre.

For any external product, game, platform, or profession the project sits
alongside, look up the domain owner's own localized interface first, then
community usage where the owner has no term.

## Distill findings into concrete, checkable rulings

Record only conventions that steer real decisions a localizer or reviewer would
otherwise split on or get wrong: voice and register, native UI and genre
conventions, recurring translationese traps, terminology, and formatting or
typography.

Write concrete rules and examples (what native writing does and what to avoid)
rather than vague adjectives such as "sound natural", because reviewers enforce
concrete rulings and treat undocumented choices as taste.

Fix concepts rather than exact surface strings so each message can inflect or
compound the term naturally.

## Keep one guide per project and mark uncertainty

Keep a single project localization guide in the repository (shared cross-locale
rules plus one section per locale), updating it in place rather than creating a
second file.

Mark external terms that could not be confirmed against the domain owner's own
UI as **unverified**, and unsettled native-speaker judgment calls as **open**,
rather than locking in guesses.
