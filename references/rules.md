# House rules for an office team

These rules come from running a real product team this way. Put the relevant ones in every brief.

## Safety

1. **Orders are not permissions.** A task added in the office never authorizes a deploy, a write to a
   live database, a push, a release, or a message to anyone outside. Ask the user in chat each time.
2. **Staging or local only.** Agents test against a staging copy, a local mock or a test database.
   If the project has no staging, the brief says "read-only against anything live".
3. **No secrets in briefs, reports, chat or the office.** Point at the env var name, never the value.
4. **Backups before risky local changes.** A builder that rewrites many files first copies them to a
   scratch backup and says where in its report.

## Ownership

5. **One writer per file.** The contract or the brief names each member's files. A second order on
   the same files waits until the first is done.
6. **Requests, not reach-ins.** A member who needs a change in someone else's file writes it in
   `not_done`; the lead routes it.
7. **The contract wins.** Builders follow it; if it is wrong they report a `contract_deviation`
   instead of silently diverging. The architect updates it.

## Quality

8. **Evidence for every claim.** file:line, command plus output, or a screenshot path.
9. **The tester does not fix.** He reports; fixes go back to the owner of the file.
10. **The judge rules on reality.** He re-checks the blocker items himself and rejects issues that
    are not real, with a reason. "Ready" means ready to show the owner, not ready to deploy.
11. **Cap fix rounds** (3 by default). After the cap, report what is still open and ask.
12. **The lead verifies before reporting.** Read the diff, run the key test, look at the screen.

## Communication

13. **The owner's language.** Order notes, chat answers, meeting replies and the final report are
    in the configured `language`. Code, paths and commands stay as they are.
14. **Short notes.** An order note is one sentence the owner can act on.
15. **Never invent progress.** A member who has not started says so.
16. **Latest instruction first.** When the owner changes direction, stop what conflicts, say what
    stopped, and resume it later from its run id.
