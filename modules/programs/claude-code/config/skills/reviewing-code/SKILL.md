---
name: reviewing-code
description: >
  Use when reviewing code changes, and after writing or changing code before
  calling it done or committing. Proves a diff correct line by line: the
  premise of each change, the traced execution path, and the evidence. Covers
  scope, edge cases, callers, tests, and the verdict format.
---

# Reviewing code

A review proves whether a change is correct. A verdict carries weight only when
it rests on evidence, so a claim you cannot prove is a finding, not a pass.
Review only. Report each defect and let the author's task fix it.

## Scope

Take the first that applies:

1. The files, commits, or diff the user names.
2. The uncommitted changes: `git diff HEAD`.
3. What the branch added: `git diff main...HEAD`. The three-dot form diffs
   from the merge-base.

## Prove each change

Walk the diff one change at a time. For each change:

1. **State the premise.** Name what the change must do and the contract it
   must keep.
2. **Trace the path.** Follow the real execution: the calls it makes, the
   values it assigns, and every caller it affects. Check the edges: empty and
   null inputs, boundaries, error paths, and concurrency.
3. **Conclude with evidence.** State whether the premise holds, backed by code
   you read or a command you ran. How the code looks is not evidence.

When the proof needs more than the diff, read further instead of assuming.
Check that the change holds for every caller, that each branch is reachable,
and that the old contract still holds. Security and edge-case handling are
part of correctness.

A comment that contradicts the code is a correctness finding, because it
misleads the next reader.

## Review the tests

Each new behavior needs a test that fails when the behavior breaks. Follow
[[skill:verifying-tests]] for the tests in scope. Report each behavior and
edge case that no test covers.

## How to work

Inspect, build, type-check, and run existing tests freely. Change no file.
Go deepest where a mistake would hurt most. Never soften a finding to be
agreeable.

## Report

Lead with one verdict: correct and ready, or changes needed. Then list the
findings, most serious first. Each finding has:

- its `file:line`
- the evidence
- the impact
- the correction

Close with what you could not prove either way.

## Related skills

- [[skill:verifying-tests]]: proving that each test can fail
- [[skill:writing-code]]: the house style a change should follow
