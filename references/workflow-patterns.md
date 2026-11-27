# Workflow patterns for the office

Every agent's `label` decides which desk shows it. Use exactly these shapes:

| label | desk | meaning on the board |
|---|---|---|
| `architect` | architect | contract phase |
| `build:<key>` | builder `<key>` | build phase (the board counts a build "done" when every builder's `build:` agent is done) |
| `task:<key>:<orderId>` | member `<key>` | work for an owner order (orderId may carry a round suffix: `o12-r2`) |
| `fix:<key>:r<N>` | builder `<key>` | fix round N |
| `tester:r<N>` / `arbiter:r<N>` | tester / judge | test and ruling of round N |

## Report schemas

The office renders these fields; keep them in every schema (add more if useful).

```js
const BUILDER_REPORT = { type: 'object', properties: {
  summary: { type: 'string' },
  files_changed: { type: 'array', items: { type: 'string' } },
  not_done: { type: 'array', items: { type: 'string' } },
  contract_deviations: { type: 'array', items: { type: 'string' } },
}, required: ['summary', 'files_changed', 'not_done'] }

const TEST_REPORT = { type: 'object', properties: {
  checks: { type: 'array', items: { type: 'object', properties: {
    name: { type: 'string' }, result: { enum: ['pass', 'fail', 'skip'] }, evidence: { type: 'string' } },
    required: ['name', 'result'] } },
  issues: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' }, severity: { enum: ['blocker', 'high', 'medium', 'low'] },
    owner: { type: 'string', description: 'member key who must fix it' }, where: { type: 'string' } },
    required: ['title', 'severity', 'owner'] } },
}, required: ['checks', 'issues'] }

const RULING = { type: 'object', properties: {
  ready: { type: 'boolean' },
  summary: { type: 'string' },
  verdicts: { type: 'array', items: { type: 'object', properties: {
    owner: { type: 'string' }, real: { type: 'boolean' }, fix: { type: 'string' }, reason: { type: 'string' } },
    required: ['owner', 'real'] } },
}, required: ['ready', 'summary', 'verdicts'] }
```

## The brief (one per agent)

Write it so the agent needs nothing else. Keep the owner's rules short and literal.

```
You are <Name>, <title>, in the <product> office (order <id>, round <n>).
Goal: <one paragraph, in the owner's words where possible>.
Your files: <paths you may edit>. Do not edit anything else; put requests in `not_done`.
Read first: <contract path>, <specific files>.
Done means: <observable result + the check that proves it>.
Rules: test on staging/local only; do not deploy, commit, push, or touch live data;
owner-facing text in <language>; <project rules from office.config.json>.
Return the <BUILDER_REPORT|TEST_REPORT|RULING> object.
```

## Pattern A — one order: builder → tester → judge, with fix rounds

```js
export const meta = {
  name: 'office-order',
  description: 'One owner order: builder, then tester, then judge, with up to 3 fix rounds',
  phases: [{ title: 'Build' }, { title: 'Test' }, { title: 'Judge' }],
}
const { order, key, brief, testBrief, judgeBrief } = args
let fixes = ''
for (let r = 1; r <= 3; r++) {
  const suffix = r === 1 ? '' : `-r${r}`
  const build = await agent(`${brief}\n${fixes}`, { label: `task:${key}:${order}${suffix}`, phase: 'Build', schema: BUILDER_REPORT })
  const test = await agent(`${testBrief}\nBuilder report:\n${JSON.stringify(build)}`, { label: `tester:r${r}`, phase: 'Test', schema: TEST_REPORT })
  const ruling = await agent(`${judgeBrief}\nBuilder:\n${JSON.stringify(build)}\nTester:\n${JSON.stringify(test)}`, { label: `arbiter:r${r}`, phase: 'Judge', schema: RULING })
  if (ruling.ready) return { rounds: r, build, test, ruling }
  fixes = 'Fix round ' + (r + 1) + '. Fix only these, nothing else:\n' +
    ruling.verdicts.filter((v) => v.real && v.owner === key).map((v) => '- ' + v.fix).join('\n')
}
return { rounds: 3, ready: false }
```

Pass the briefs through `args` (an object), and the schemas inline in the script.

## Pattern B — new feature across areas

```js
export const meta = {
  name: 'office-feature',
  description: 'Contract, parallel builders by file ownership, test, ruling, fix rounds',
  phases: [{ title: 'Contract' }, { title: 'Build' }, { title: 'Test' }, { title: 'Judge' }, { title: 'Fix' }],
}
const { goal, builders, contractPath } = args // builders: [{key, files, brief}]
await agent(`Write ${contractPath} for: ${goal}. Name every builder's files: ${JSON.stringify(builders.map((b) => ({ key: b.key, files: b.files })))}.`,
  { label: 'architect', phase: 'Contract' })
let reports = await parallel(builders.map((b) => () =>
  agent(`${b.brief}\nFollow ${contractPath}. Your files only: ${b.files.join(', ')}.`, { label: `build:${b.key}`, phase: 'Build', schema: BUILDER_REPORT })))
for (let r = 1; r <= 3; r++) {
  const test = await agent(`Test everything against ${contractPath}. Builder reports: ${JSON.stringify(reports)}`, { label: `tester:r${r}`, phase: 'Test', schema: TEST_REPORT })
  const ruling = await agent(`Rule on readiness. Reports: ${JSON.stringify({ reports, test })}`, { label: `arbiter:r${r}`, phase: 'Judge', schema: RULING })
  if (ruling.ready) return { rounds: r, ruling }
  const owners = [...new Set(ruling.verdicts.filter((v) => v.real).map((v) => v.owner))]
  reports = await parallel(owners.map((k) => () => {
    const b = builders.find((x) => x.key === k) || { files: [] }
    const todo = ruling.verdicts.filter((v) => v.real && v.owner === k).map((v) => '- ' + v.fix).join('\n')
    return agent(`Fix round ${r + 1}. Your files only: ${b.files.join(', ')}.\n${todo}`, { label: `fix:${k}:r${r}`, phase: 'Fix', schema: BUILDER_REPORT })
  }))
}
return { ready: false }
```

The parallel step is safe only because each builder owns different files. If two builders need the
same file, give it to one and let the other ask in `not_done`.

## Pattern C — study / plan only

An order that asks for a plan, a spec or a report: one agent, `task:architect:<id>` (or the member
who knows the area), writes the document to a path you name, then you show it to the owner before
any build order is created from it.

## Stop, change, resume

- Stop: `TaskStop` with the workflow's task id. Set its orders back to `accepted` with "paused".
- Change the plan: edit the persisted script (`scriptPath` from the tool result), then
  `Workflow({ scriptPath, resumeFromRunId })`. Agents before the first edited call replay from cache.
- Always tell the owner what stopped and what will resume.
