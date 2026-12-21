---
name: verifying-tests
description: >
  Use after writing or changing any test, and when auditing tests. Proves that
  each test is genuine: it asserts the behavior it claims, and it fails for
  the expected reason when that behavior breaks. The proof injects a temporary
  fault into the code under test, runs the test, and reverts the fault.
---

# Verifying tests

A test that cannot fail is worse than no test, because it reports safety that
does not exist. Reading a test finds the obvious dead ones. Only running it
against broken code proves that it bites.

## Scope

Take the first that applies:

1. The tests the user names.
2. The tests among the uncommitted changes: `git diff HEAD`.
3. The tests the branch added: `git diff main...HEAD`.

Read each test in full, and the code it exercises, before judging it.

## Read each test

Establish each point with evidence:

- **It tests its claim.** The body asserts the behavior that the name
  promises.
- **Its assertions run.** No branch, early return, or swallowed exception
  skips them, and each checks a meaningful result.
- **It is not tautological.** The expected value is a literal, not a copy of
  the production computation. The assertion does not merely confirm what a
  mock was told to return.
- **It is deterministic.** It does not depend on the clock, randomness, test
  order, or the network.

## Prove it can fail

1. **Green baseline.** Find how the project runs its tests. Run the tests in
   scope and confirm that they pass.
2. **Predict the failure.** Before you break anything, state which test must
   fail and what its failure message must report.
3. **Inject one fault.** Make a minimal change to the code under test that
   breaks one claimed behavior: flip a comparison, drop a line, or return a
   wrong constant. Rerun the test.
   - It fails as predicted: the test covers that behavior.
   - It fails for another reason, such as a crash or a setup error: the test
     does not prove the behavior. Report it.
   - It still passes: the test does not exercise what it claims. Report it.
4. **Revert.** Copy each file to a temporary path before you change it.
   Restore the file afterward and confirm with `cmp` that it matches the copy.

Inject one fault at a time. Never change a test's own assertions to force a
result. Confirm with `git status` that the tree is unchanged before you
finish.

When no runner exists or the tests cannot run, say so plainly. Argue from the
code instead, and mark the result as argued, not executed.

## Report

List the weak and broken tests first. Give each test one verdict:

- **Sound:** it failed as predicted. Name the fault.
- **Weak:** it failed for the wrong reason, or it covers less than its name
  claims.
- **Broken:** it still passed with the behavior broken.

Then list each behavior and edge case that no test covers, and anything you
could not run.

## Related skills

- [[skill:writing-tests]]: the house style for tests
- [[skill:reviewing-code]]: proving the change that the tests cover
