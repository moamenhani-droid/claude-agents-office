# office.config.json

Lives at `<project>/.claude/office/office.config.json` (or the path in `OFFICE_CONFIG`).
Every field is optional.

| field | default | meaning |
|---|---|---|
| `title` | `مكتب الفريق` | Page title and header. |
| `product` | `""` | Product name: board title and the laptop on the desk. |
| `teamName` | `the build team` | How the chat/meeting prompts name the team. |
| `meetingTitle` | `اجتماع الفريق` | Meeting room header. |
| `language` | `English` | Language of chat answers, meeting replies and minutes. |
| `rules` | `[]` | Extra one-line rules added to every chat/meeting prompt (brand names, tone, gender forms). |
| `contract` | `docs/CONTRACT.md` | Shared contract, relative to the project. Shown on the meeting-room board and used to ground chat. |
| `port` | `8099` | Port when none is passed on the command line. |
| `chatModel` | `sonnet` | Model for chat and meetings (`claude -p --model`). |
| `historyDays` | `3` | Workflow runs older than this are not shown. |
| `workflowsDir` | auto | Folder holding `wf_*` runs. Auto = every `~/.claude/projects/<project-slug>/*/subagents/workflows`. |
| `mainSession` | `""` | Prefix of the lead session's id. That session is the Executive Manager: it is tagged "main" and its live work shows at the manager's desk. |
| `logos` | `{}` | `{ "logo": "path.svg", "logo-white": "...", "mark": "..." }`, relative to the project. |
| `members` | — | `{ key: { name, title, task, method } }`. Up to 5 builder keys plus the core keys `manager` (Executive Manager), `architect` (Planner), `tester`, `arbiter` (Judge). Core keys you leave out get English defaults. |

After the first save from the office, `team.json` holds the live team; `members` in the config only
seeds it. To reset, delete `team.json`.

## Runtime files (git-ignored by setup.sh)

`.claude/office/team.json`, `chat.jsonl`, `meeting.jsonl`, `meeting-actions.json`, `meeting-minutes.md`, and the Planner's plans `PLAN-<orderId>.md`.

## Server endpoints

| method | path | use |
|---|---|---|
| GET | `/state` | all agents of recent runs, with events and reports |
| GET | `/screen?key=` | one member's latest tool calls with contents |
| GET | `/team` | config, members, last 60 orders, recent sessions |
| POST | `/team/order` | `{kind:"task", key, text, method?}` or `{kind:"replace", key, name, title, task, method}` |
| POST | `/team/order-status` | `{id, status: new|accepted|working|done|declined, note}` (lead only) |
| GET/POST | `/chat`, `/chat/reply` | member chat; `/chat/reply` lets the lead answer as a member |
| GET/POST | `/meeting`, `/meeting/minutes` | meeting messages, action items, minutes |
| GET | `/contract` | the contract text |
| GET | `/plan?id=<orderId>` | the Planner's plan for an order (`.claude/office/PLAN-<orderId>.md`) |

`/state`, `/screen` and `/team` pass through a redaction filter before they leave the server: ssh/scp
command lines, IP addresses, `user@host` and e-mail addresses, `.ssh` paths, key files and secret-looking
environment values are replaced with `[hidden]`. An agent counts as working only while its transcript
changed in the last 20 minutes; older silent runs show as stopped.

The server listens on 127.0.0.1 only. It has no login: do not expose the port.
