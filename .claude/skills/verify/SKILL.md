---
name: verify
description: Check a change to the Pier platform end to end before it is released. Use before marking any PR ready, before merging, after fixing review comments, and whenever asked whether something works.
---

# Verify a change before release

Merging deploys pier.vip to members within a minute, so the check happens here. Passing tests are
not enough: use the changed screen the way a member would.

## 1. Run the full check

```
npm run lint && npm test && npm run verify
```

`npm run verify` builds the app on mocked data and opens every page as a Premium member, Standard
member, admin and signed-out visitor, on desktop and phone. It also uses the main flows, feeds in
awkward data and simulates a data outage. Failures are listed in `shots/verify/report.md` with a
screenshot. In Claude's cloud container, set `SHOTS_CHROMIUM=/opt/pw-browsers/chromium`.

## 2. Check the change itself

The full check covers what already existed. For what this branch adds or changes:

1. List the behaviors the diff changes, including ones the PR description doesn't mention.
2. For each, add a check to `scripts/verify/verify.mjs` if a member could notice it breaking. New
   data shapes go in `scripts/shots/fixtures.mjs`, in both `normal` and `worst`.
3. Confirm the new check fails without the change. A check that can't fail proves nothing.
4. Look at the screens: `npm run shots`, then `npm run shots -- --worst`. Open the images.

## 3. Try to break it

Try each that applies: empty, very long and non-Latin text; zero, missing and huge numbers; double
click and double submit; back button and refresh halfway; slow network (`npm run shots -- --slow`);
keyboard only; a Standard member opening a Premium link; an expired session.

## 4. Database and edge function changes

Mocked data can't test these. Follow "Checking a database change" in `docs/SECURITY.md`.

## 5. Run it again

Any fix after step 1 means step 1 runs again from the start. Stop only when a full run passes with
no code changes after it.

## Report

State, in this order: the result of the last full run (for example "130 of 130"), what you checked
by hand, what you could not check and why, and anything that still looks wrong. Never report a
check as passed if it was skipped.
