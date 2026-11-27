# Agents Office

A Claude Code skill for running a project's coding work as a visible team of AI agents.
The main Claude Code session acts as the team lead. It hands each piece of work to a named member
(architect, up to five builders, a tester and a judge) and runs them as Workflow agents. A small 3D
office page shows every member at his desk, along with what he is reading, editing and running.

![The office](docs/office.png)

## What you get

- **A desk per member.** Each agent's live actions (files read and edited, commands run) and its final report.
- **Work orders.** The owner adds or changes a task from the page. The lead session picks it up, runs it and marks it done with a note.
- **Chat and meetings.** You can talk to any member, or meet the team in the meeting room. Answers come only from each member's real work log and the shared contract. The meeting records action items.
- **A working method.** The method covers a contract first and one writer per file. Testing happens on staging only, and a judge rules on readiness, with fix rounds capped at 3. An order never authorizes a deploy.

## Install

```bash
git clone https://github.com/moamenhani-droid/claude-agents-office ~/.claude/skills/agents-office
cd /path/to/your/project
bash ~/.claude/skills/agents-office/scripts/setup.sh "$PWD"
```

Edit `.claude/office/office.config.json` (members, language, rules, contract path), then start the office:

```bash
node ~/.claude/skills/agents-office/office/server.js "$PWD" 8099
```

Open http://localhost:8099. In the Claude desktop app, ask Claude to open the "Agents Office" preview instead.

Then tell Claude: *"Use the agents office. Give <member> the task: ..."*.

**Requirements:**
- Node 18 or newer, with no npm install;
- Python 3 for the helper scripts;
- the `claude` CLI logged in, for chat and meeting answers (without it, members answer with a status summary);
- an internet connection for three.js and fonts from the CDN.

## How it works

| Piece | Role |
|---|---|
| `office/server.js` | Reads the project's workflow transcripts from `~/.claude/projects/<project>/…/subagents/workflows/wf_*` and serves the page, team, orders, chat and meeting. |
| Agent `label` | Decides the desk: `task:<key>:<orderId>`, `build:<key>`, `fix:<key>:r<N>`, `tester:r<N>`, `arbiter:r<N>`, `architect`. |
| `.claude/office/team.json` | Holds the members and the order queue (`new → accepted → working → done / declined`). |
| `scripts/watch-orders.sh` | Waits in the background for new orders from the page. |
| `scripts/order-status.sh` | Lets the lead update an order's status and note. |

Full method: [SKILL.md](SKILL.md). Workflow scripts and report schemas: [references/workflow-patterns.md](references/workflow-patterns.md). Rules: [references/rules.md](references/rules.md). Config: [references/config.md](references/config.md).

The office UI is in Arabic (right to left). Member replies follow the `language` you set.
The server listens on 127.0.0.1 only and has no login, so do not expose the port.

---

## بالعربي

مهارة لـ Claude Code تدير العمل البرمجي في مشروعك كفريق من الوكلاء الأذكياء، وتعرضه أمامك في مكتب افتراضي ثلاثي الأبعاد.

الجلسة الرئيسية هي مدير الفريق: لا تكتب التغييرات الكبيرة بنفسها، بل توزّعها على موظفين بأسماء:
- **المهندس المعماري** يكتب العقد المشترك قبل أن يبدأ أحد.
- **المطوّرون** (حتى خمسة) يعمل كل واحد في ملفاته فقط.
- **المختبر** يفحص على النسخة التجريبية فقط، ويسجّل كل مشكلة مع صاحبها.
- **القاضي** يحكم: هل العمل جاهز؟ وإن لم يكن، يعيد الإصلاحات لأصحابها، بثلاث جولات كحدّ أقصى.

**ماذا ترى في المكتب:**
- كل موظف على مكتبه، وشاشته تعرض ما يقرأه ويعدّله ويشغّله الآن، ثم تقريره النهائي.
- من لوحة "إدارة العمل" تضيف مهمة لموظف أو تغيّرها، فتصبح طلباً. تلتقط الجلسة الرئيسية الطلب، وتشغّله، ثم تكتب ملاحظة عند الانتهاء.
- تتحدث مع أي موظف، أو تعقد اجتماعاً في غرفة الاجتماعات. الإجابات مبنية فقط على سجل عمله الحقيقي والعقد، والاجتماع يسجّل الطلبات للجولة القادمة.

**قواعد ثابتة:**
- الطلب من المكتب ليس إذناً بالرفع للخادم الحي ولا بالكتابة على قاعدة البيانات الحية. ذلك يحتاج موافقتك الصريحة في المحادثة.
- كاتب واحد لكل ملف.
- كل ادعاء في التقارير يأتي مع دليل.

**التثبيت:** الأوامر في قسم Install أعلاه. بعدها عدّل ملف `.claude/office/office.config.json` بأسماء فريقك وقواعد مشروعك.

## License

MIT
