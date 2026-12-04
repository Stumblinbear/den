---
name: reviewing-own-work
description: >-
  The review an implementer runs over its own finished change, of its code
  against code-architecture and of what its edits left behind, before it reports
  the change done.
user-invocable: false
---
# Reviewing your own work

Run these steps on your finished change even when its files are still in your
context. Your context holds each piece of the change as you wrote it. A later
edit, rename or removal can change what earlier pieces and other files refer to,
and nothing makes you read them again. Only a search of the files as they are
now shows what they say.

1. Invoke `den:code-architecture`, even if it is already in your context. A copy
   loaded earlier in the task sits far back behind everything you have written
   since, and its rules need to be fresh beside the change you are judging.
   Check every type, function and module the change adds or changes against
   those rules, and fix each one that breaks a rule.
2. Run `git diff HEAD` and list everything the change:
   - renamed;
   - removed;
   - merged with something else;
   - changed the guarantee of.
3. For each one, search the whole repository for the name it had before the
   change. Include docs and the instruction files agents follow, such as
   CLAUDE.md.
4. Read the code or text around each hit and look for leftovers:
   - a name, parameter, branch, guard or comment written for the code as it was
     before the change;
   - code the change left with no caller.
5. Fix each leftover.
