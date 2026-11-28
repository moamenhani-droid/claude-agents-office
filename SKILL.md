---
name: agents-office
description: Run a project's coding work as a visible team of AI agents inside a 3D "virtual office". Use when the user wants to manage work through named agent employees (executive manager, planner, builders, tester, judge), hand tasks to specific members, watch each agent's live screen at its desk, chat with an agent or hold a team meeting, or queue work orders from a browser page that the main Claude Code session then picks up and runs as workflows. Triggers include "virtual office", "agents office", "team of agents", "give this task to <member>", "المكتب", "الموظفين", "وزّع المهام على الفريق".
---

# Agents Office

A way of working, plus the small app that makes it visible. The main Claude Code session is the
**Executive Manager** (key `manager`). Every request from the owner goes to him. He never writes the
big changes himself: the **Planner** (key `architect`) writes the execution plan first, then the
manager hands each piece to a named member, runs them as Workflow agents, and the office page (node,
no dependencies) shows every member at a desk with what he is reading, editing and running, live.
Set `mainSession` in the config so the manager's desk shows the main session's own work.

```
owner (browser, office page)            main session (team lead)                 members (workflow agents)
  add / change a task  ── team.json ──>  watcher sees status "new"
                                          accepts, writes the brief      ──>   task:<member>:<order>
                                          status "working"                      planner -> builder(s) -> tester -> judge
  sees each desk live  <── transcripts ─  reads the result, verifies     <──   structured report
                                          status "done" + note, tells owner
```

## When to use

- The user asks for an office, a team, named employees, or to assign work to a member.
- A change is big enough to split by file ownership (backend / web / mobile / admin ...) and needs a
  contract, a test pass and a ruling before it is shown.
- The user wants to watch or steer agents from a page instead of the terminal.

For a one-file fix, do it directly; the office adds nothing.

## Setup (once per project)

1. Install the skill where Claude Code finds it, e.g. `~/.claude/skills/agents-office/` (this repo).
2. From the project root run:
   ```bash
   bash ~/.claude/skills/agents-office/scripts/setup.sh "$PWD"
   ```
   It creates `.claude/office/office.config.json` from the template (if missing), adds an
   "Agents Office" entry to `.claude/launch.json`, and git-ignores the office's runtime files.
3. Edit `.claude/office/office.config.json`: product name, team language, extra rules, the
   contract path, `mainSession`, and the members (up to 5 builders + `manager`, `architect`,
   `tester`, `arbiter`).
   See [references/config.md](references/config.md).
4. Open it: `preview_start` with name "Agents Office" in the desktop app, or
   `node ~/.claude/skills/agents-office/office/server.js "$PWD" 8099` and open http://localhost:8099.
5. Start the order watcher in the background (step "Orders" below).

## The team

| key | role | label(s) it works under |
|---|---|---|
| `manager` | Executive Manager = the main session. Takes every request, routes it, verifies and reports. | (the main session itself) |
| `architect` | Planner. First step of every order: writes `.claude/office/PLAN-<orderId>.md` (steps, files, tests, who builds it) and, for multi-area work, the shared contract. | `task:architect:<order>`, `architect` |
| builders (≤5, your keys) | Each owns a set of files and builds only there, against the contract. | `build:<key>`, `task:<key>:<order>`, `fix:<key>:r<N>` |
| `tester` | Reads everyone's work, runs tests on staging only, files issues with a severity and an owner. | `tester:r<N>`, `task:tester:<order>` |
| `arbiter` (judge) | Reads the builders' and tester's reports, rules ready / not ready, sends real fixes back. | `arbiter:r<N>`, `task:arbiter:<order>` |

**The label is the whole link between a workflow agent and a desk.** The office reads
`agent-*.meta.json` → `description` (the `label` you pass to `agent()`), and puts the agent at the
desk whose key matches. A wrong label means an invisible agent.

## Orders (the owner's queue)

The owner adds or changes work from the office ("إدارة العمل" panel). Each change becomes an order in
`.claude/office/team.json`:

`new → accepted → working → done | declined`, each with a short `note` the owner reads.

1. Watch for new orders in the background (re-start it after it fires):
   ```bash
   bash ~/.claude/skills/agents-office/scripts/watch-orders.sh "$PWD/.claude/office/team.json"
   ```
2. When it fires: read the order, set `accepted`, and tell the user in one line what will run.
3. Launch the work as a Workflow whose agents carry `task:<key>:<orderId>` labels. Set `working`.
4. When the workflow returns: verify the result yourself (diff, tests, a screenshot), then set
   `done` with a one-sentence note, or `declined` with the reason.
   ```bash
   bash ~/.claude/skills/agents-office/scripts/order-status.sh o12 done "Health endpoint added, 14/14 tests pass" 8099
   ```

Orders are requests, not permissions. **An order never authorizes a deploy, a live-database write,
a push, or anything outward-facing.** Those still need the user's explicit yes in the chat.

## Running the work

Default chain for one order: planner → builder → tester → judge, with fix rounds while the judge
says "not ready" (cap at 3 rounds, then report to the owner). The planner's agent writes the plan to
`.claude/office/PLAN-<orderId>.md`; the office shows it on the order. For a new feature across several
areas: planner (plan + contract) → builders in parallel → tester → judge → fix rounds. Full scripts, report schemas and
the brief template: [references/workflow-patterns.md](references/workflow-patterns.md).

Rules every brief carries (details in [references/rules.md](references/rules.md)):

- **File ownership.** Two agents never edit the same file at the same time. The contract (or the
  brief) names each member's files; anything outside goes in the report as a request.
- **Staging only.** No deploy, no live DB, no push, no commit unless the user said so in chat.
- **Structured report.** Every agent returns the schema for its role; the office renders it.
- **Owner's language.** Owner-facing text (notes, chat, meeting) in the configured language.
- **Evidence.** Claims in reports point at a file:line, a command output, or a screenshot.

## Priorities and interruptions

- The owner's latest instruction comes first. If it conflicts with a running workflow, stop it
  (`TaskStop`), then resume later with `Workflow({scriptPath, resumeFromRunId})`; finished agents
  replay from cache.
- "Pause everything" → stop all workflows, note each order as `accepted` with "paused"; "resume" →
  resume each from its run id.
- One writer per set of files: queue a second order on the same files until the first is done.

## Chat and meetings

- Clicking a member opens a chat. The server answers with a headless `claude -p` (model from
  `chatModel`, no tools) grounded only in that member's work log and the contract. Members cannot
  change a running task mid-way; requests are recorded for the next round.
- The meeting room answers as 1–4 relevant members and records **action items** in
  `.claude/office/meeting-actions.json`. Treat open action items like new orders: read them,
  confirm with the user when they need a decision, then run them.
- If the `claude` CLI is not logged in, chat falls back to a status summary from the work log.

## Reporting back

After each order: verify, update the order note, and give the user a short report in their
language: what changed (files), what was tested and how, what is not done, and what needs their
decision. Never report a member's claim as fact before checking it.

## Files

- `office/server.js`, `office/index.html` — the office (Node ≥18, no npm install; three.js, the
  Rocketbox people and the Poly Haven furniture load from pinned CDN URLs, see `CREDITS.md`).
- `office/assets/*.svg` — default logos; override with `logos` in the config.
- `templates/office.config.example.json` — starting config.
- `scripts/setup.sh`, `scripts/watch-orders.sh`, `scripts/order-status.sh`.
- `references/workflow-patterns.md`, `references/rules.md`, `references/config.md`.
