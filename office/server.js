// Agents Office: a 3D office that shows a Claude Code workflow's agents at their desks,
// lets the owner chat with each one, hold a meeting, and queue work orders.
//   node server.js [projectDir] [port]
// Settings come from office.config.json in the project (.claude/office/office.config.json),
// or the file named by OFFICE_CONFIG. Runtime data (team.json, chat, meetings) lives next to it.
const http = require('http');
const fs = require('fs');
const path = require('path');
const HOME = process.env.HOME || process.env.USERPROFILE || '';

const PROJECT_DIR = path.resolve(process.argv[2] || process.env.OFFICE_PROJECT || process.cwd());
const DATA = path.resolve(PROJECT_DIR, process.env.OFFICE_DATA || '.claude/office');
try { fs.mkdirSync(DATA, { recursive: true }); } catch {}
const CFG_FILE = process.env.OFFICE_CONFIG || path.join(DATA, 'office.config.json');
let CFG = {};
try { CFG = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch {}
const PORT = Number(process.argv[3] || process.env.PORT || CFG.port || 8099);
const PAGE = path.join(__dirname, 'index.html');
const CONTRACT = path.resolve(PROJECT_DIR, CFG.contract || 'docs/CONTRACT.md');
const TEAM_NAME = CFG.teamName || 'the build team';
const LANG = CFG.language || 'English';
const RULES = ['Never use emojis.', ...(CFG.rules || [])].map((r) => '- ' + r).join('\n');
const CHAT_MODEL = CFG.chatModel || 'sonnet';
const HISTORY_MS = (CFG.historyDays || 3) * 86400e3; // older workflow runs are not shown
// Claude Code keeps each project's transcripts under ~/.claude/projects/<path with every
// non-alphanumeric character turned into "-">; workflow runs sit in <session>/subagents/workflows/wf_*.
const PROJ = path.join(HOME, '.claude', 'projects', PROJECT_DIR.replace(/[^a-zA-Z0-9]/g, '-'));
function wfRoots() {
  if (CFG.workflowsDir) return [path.resolve(PROJECT_DIR, CFG.workflowsDir)];
  const out = [];
  try { for (const n of fs.readdirSync(PROJ)) { const d = path.join(PROJ, n, 'subagents', 'workflows'); if (fs.existsSync(d)) out.push(d); } } catch {}
  return out;
}
function allRuns() {
  const out = [];
  for (const r of wfRoots()) {
    try {
      for (const n of fs.readdirSync(r)) {
        if (!n.startsWith('wf_')) continue;
        const t = fs.statSync(path.join(r, n)).mtimeMs;
        if (Date.now() - t < HISTORY_MS) out.push({ d: path.join(r, n), t });
      }
    } catch {}
  }
  return out.sort((a, b) => b.t - a.t);
}
// The newest run is the "live" one; older runs still show what each member finished.
let DIR = '';
function pickDir() { const r = allRuns(); if (r.length) DIR = r[0].d; }

const cache = {}; // file -> {offset, rest, events[], meta}

function short(s, n) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function base(p) { return p ? String(p).split('/').slice(-2).join('/') : ''; }

// Turns one tool call into a plain-language action.
function describe(name, input) {
  input = input || {};
  switch (name) {
    case 'Read': return { verb: 'read', text: base(input.file_path) };
    case 'Write': return { verb: 'write', text: base(input.file_path), file: input.file_path };
    case 'Edit': case 'MultiEdit': return { verb: 'edit', text: base(input.file_path), file: input.file_path };
    case 'Bash': return { verb: 'run', text: short(input.description || input.command, 110), cmd: short(input.command, 400) };
    case 'Grep': return { verb: 'search', text: short(input.pattern, 80) };
    case 'Glob': return { verb: 'search', text: short(input.pattern, 80) };
    case 'StructuredOutput': return { verb: 'report', text: '' };
    case 'ToolSearch': return { verb: 'tools', text: '' };
    case 'Skill': return { verb: 'skill', text: input.skill || '' };
    case 'Agent': return { verb: 'delegate', text: short(input.description, 80) };
    default: return { verb: 'other', text: name };
  }
}

function readAgent(file) {
  const st = fs.statSync(file);
  let c = cache[file];
  if (!c) c = cache[file] = { offset: 0, rest: '', events: [], rich: [], report: null, firstTs: null, lastTs: null, tools: 0, files: new Set(), finalText: '' };
  if (st.size > c.offset) {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(st.size - c.offset);
    fs.readSync(fd, buf, 0, buf.length, c.offset);
    fs.closeSync(fd);
    c.offset = st.size;
    const lines = (c.rest + buf.toString('utf8')).split('\n');
    c.rest = lines.pop();
    for (const l of lines) {
      if (!l.trim()) continue;
      let d; try { d = JSON.parse(l); } catch { continue; }
      const ts = d.timestamp;
      if (ts) { c.firstTs = c.firstTs || ts; c.lastTs = ts; }
      const content = (d.message && d.message.content) || [];
      if (d.type === 'user') {
        // tool results: attach the real output to the screen entry of that call
        for (const b of Array.isArray(content) ? content : []) {
          if (b.type !== 'tool_result') continue;
          const r = c.rich.find((x) => x.id === b.tool_use_id);
          if (!r) continue;
          let txt = typeof b.content === 'string' ? b.content : (Array.isArray(b.content) ? b.content.map((x) => x.text || '').join('\n') : '');
          r.result = txt.slice(0, 9000);
          r.error = !!b.is_error;
        }
        continue;
      }
      if (d.type !== 'assistant') continue;
      for (const b of Array.isArray(content) ? content : []) {
        if (b.type === 'tool_use') {
          const i = b.input || {};
          const rich = { id: b.id, ts, tool: b.name, file: i.file_path || i.path || '', pattern: i.pattern || '', cmd: i.command || '', desc: i.description || '' };
          if (b.name === 'Edit') { rich.old = String(i.old_string || '').slice(0, 5000); rich.new = String(i.new_string || '').slice(0, 5000); }
          if (b.name === 'MultiEdit') { rich.old = (i.edits || []).map((e) => e.old_string).join('\n…\n').slice(0, 5000); rich.new = (i.edits || []).map((e) => e.new_string).join('\n…\n').slice(0, 5000); }
          if (b.name === 'Write') rich.content = String(i.content || '').slice(0, 12000);
          if (b.name === 'StructuredOutput') rich.content = JSON.stringify(i, null, 2).slice(0, 6000);
          c.rich.push(rich);
          if (c.rich.length > 60) c.rich.shift();
        }
      }
      for (const b of Array.isArray(content) ? content : []) {
        if (b.type === 'text' && b.text && b.text.trim()) {
          c.events.push({ ts, kind: 'say', text: short(b.text, 600) });
          c.finalText = b.text;
        } else if (b.type === 'tool_use') {
          c.tools++;
          const a = describe(b.name, b.input);
          if (a.file) c.files.add(a.file);
          if (b.name === 'StructuredOutput') c.report = b.input;
          c.events.push({ ts, kind: 'act', tool: b.name, ...a });
        }
      }
    }
    if (c.events.length > 400) c.events = c.events.slice(-400);
  }
  return c;
}

function readRun(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return { agents: [], wfDone: false }; }
  const journal = {};
  let wfDone = false;
  try {
    for (const l of fs.readFileSync(path.join(dir, 'journal.jsonl'), 'utf8').split('\n')) {
      if (!l.trim()) continue;
      let d; try { d = JSON.parse(l); } catch { continue; }
      if (d.agentId) (journal[d.agentId] = journal[d.agentId] || []).push(d.type);
      if (/^(completed|finished|done|returned)$/.test(d.type) && !d.agentId) wfDone = true;
    }
  } catch {}
  const agents = [];
  for (const n of names) {
    const m = /^agent-(.+)\.jsonl$/.exec(n);
    if (!m) continue;
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, `agent-${m[1]}.meta.json`), 'utf8')); } catch {}
    const c = readAgent(path.join(dir, n));
    const types = journal[m[1]] || [];
    const failed = types.includes('failed') && !c.report;
    const finished = types.some((t) => t !== 'started') || !!c.report;
    agents.push({
      id: m[1], run: dir,
      label: meta.description || m[1],
      phase: meta.workflowPhase || '',
      status: failed ? 'failed' : finished ? 'done' : 'working',
      idleMs: c.lastTs ? Date.now() - Date.parse(c.lastTs) : 0,
      firstTs: c.firstTs,
      lastTs: c.lastTs,
      tools: c.tools,
      files: [...c.files].map((f) => base(f)),
      events: c.events.slice(-120),
      report: c.report,
      finalText: finished ? short(c.finalText, 1500) : '',
    });
  }
  return { agents, wfDone };
}

// Every run of this build is merged: an agent that finished in an earlier run still shows as finished,
// and a later run's agent with the same label replaces it. Agents of an earlier run that never
// finished (stopped or killed) are dropped once a newer copy exists.
function state() {
  pickDir();
  let runs = [];
  runs = allRuns().reverse().map((r) => r.d);
  if (!runs.length && DIR) runs = [DIR];
  const byLabel = new Map();
  let wfDone = false;
  for (const dir of runs) {
    const r = readRun(dir);
    if (dir === DIR) wfDone = r.wfDone;
    for (const a of r.agents.sort((x, y) => String(x.firstTs).localeCompare(String(y.firstTs)))) {
      const prev = byLabel.get(a.label);
      const newest = dir === DIR;
      // inside one run, a later copy (a resumed attempt) wins only if it finished or the run is the live one
      if (!prev || newest || a.status === 'done' || prev.status !== 'done') byLabel.set(a.label, a);
    }
  }
  const agents = [...byLabel.values()].filter((a) => !(a.status === 'working' && a.run !== DIR));
  agents.sort((a, b) => String(a.firstTs).localeCompare(String(b.firstTs)));
  let contract = null;
  try { const s = fs.statSync(CONTRACT); contract = { size: s.size, mtime: s.mtime }; } catch {}
  return { now: new Date().toISOString(), agents, contract, wfDone };
}

// ---------- chat ----------
// Messages live in chat.jsonl next to this file: {ts, key, from:'user'|'agent'|'system', text, pending?}.
const { execFile } = require('child_process');
const CHAT = path.join(DATA, 'chat.jsonl');
const TITLES = {}; // key -> one-line description, filled from team.json by syncTitles()
function chatAll() {
  try { return fs.readFileSync(CHAT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}
function chatAdd(m) { fs.appendFileSync(CHAT, JSON.stringify({ ts: new Date().toISOString(), ...m }) + '\n'); }
function roleKey(label) {
  if (label === 'architect') return 'architect';
  let m = /^build:(.+)$/.exec(label) || /^fix:([^:]+):/.exec(label) || /^task:([^:]+):/.exec(label); if (m) return m[1];
  m = /^(tester|arbiter):/.exec(label); return m ? m[1] : label;
}
function agentBrief(key) {
  const s = state();
  const mine = s.agents.filter((a) => roleKey(a.label) === key);
  const lines = [];
  for (const a of mine) {
    lines.push(`[${a.label}] status=${a.status} files=${a.files.join(', ')}`);
    for (const e of a.events.slice(-70)) lines.push(e.kind === 'say' ? `said: ${e.text}` : `${e.verb}: ${e.text}`);
    if (a.report) lines.push('final report: ' + JSON.stringify(a.report).slice(0, 4000));
  }
  let contract = '';
  try { contract = fs.readFileSync(CONTRACT, 'utf8').slice(0, 7000); } catch {}
  return { started: mine.length > 0, log: lines.join('\n').slice(-14000), contract };
}
// Instant answer built from the employee's real work log, used when the headless claude CLI cannot run.
// The main session may add a fuller answer afterwards through /chat/reply.
const VERB_AR = { read: 'أقرأ', write: 'أكتب', edit: 'أعدّل', run: 'أشغّل', search: 'أبحث عن', report: 'أكتب تقريري', tools: 'أجهّز أدواتي', skill: 'أستخدم مهارة', delegate: 'أكلّف مساعداً', other: 'أستخدم' };
function quickReply(key) {
  const name = String(TITLES[key] || key).split('،')[0];
  const mine = state().agents.filter((a) => roleKey(a.label) === key);
  const a = mine[mine.length - 1];
  const lines = [`أهلاً، أنا ${TITLES[key] || key}.`];
  if (!a || a.status === 'failed') {
    lines.push('لم يبدأ دوري بعد. أبدأ عندما ينهي الفريق الذي قبلي عمله.');
  } else if (a.status === 'working') {
    const act = [...a.events].reverse().find((e) => e.kind === 'act');
    lines.push('أعمل الآن.' + (act ? ` آخر خطوة: ${VERB_AR[act.verb] || ''} ${act.text}`.trimEnd() + '.' : ''));
    if (a.files.length) lines.push(`عدّلت حتى الآن ${a.files.length} ملف: ${a.files.slice(-6).join('، ')}.`);
  } else {
    const rep = a.report || {};
    const files = (rep.files_changed || a.files || []).length;
    lines.push(`أنهيت عملي${files ? ` وعدّلت ${files} ملف` : ''}.`);
    if ((rep.not_done || []).length) lines.push(`بقي ${rep.not_done.length} أمر لم يكتمل، وهو مذكور في تقريري في البريد الداخلي.`);
    if (rep.issues) lines.push(`وجدت ${rep.issues.length} مشكلة في الاختبار.`);
    if (rep.ready !== undefined) lines.push(rep.ready ? 'حكمي: العمل جاهز.' : 'حكمي: العمل ليس جاهزاً بعد، والإصلاحات أُرسلت لأصحابها.');
  }
  lines.push('سأرسل لك رداً أوفى على سؤالك بعد قليل.');
  return lines.join('\n');
}

// The CLI must not inherit the desktop app's session variables (ANTHROPIC_BASE_URL, CLAUDE_CODE_*),
// or it tries the app's auth and fails; a clean environment uses the owner's own terminal login.
const CLEAN_ENV = { HOME: process.env.HOME, USER: process.env.USER, PATH: process.env.PATH, LANG: 'en_US.UTF-8', TERM: 'xterm' };
function reply(key, question) {
  const b = agentBrief(key);
  const thread = chatAll().filter((m) => m.key === key).slice(-10).map((m) => `${m.from === 'user' ? 'Owner' : 'You'}: ${m.text}`).join('\n');
  const prompt = `You are ${TITLES[key] || key}, a member of ${TEAM_NAME}, chatting with the owner inside the virtual office.
Answer in ${LANG}, first person, short and concrete (max ~120 words), friendly and professional.
${RULES}
Base every claim ONLY on your work log and the contract below; if you have not started, say you are waiting for your turn and what you will do.
You cannot change your running task mid-way: if the owner asks for a change, say clearly that you wrote it down and it goes to the team lead (the main session) to apply in the next fix round.
--- YOUR WORK LOG (latest last) ---
${b.log || '(not started yet)'}
--- CONTRACT (excerpt) ---
${b.contract || '(not written yet)'}
--- CHAT SO FAR ---
${thread}
Owner: ${question}
You:`;
  execFile('claude', ['-p', '--model', CHAT_MODEL, '--tools', '', '--no-session-persistence', '--output-format', 'text'], { timeout: 120000, maxBuffer: 1 << 20, cwd: DATA, env: CLEAN_ENV }, (err, stdout, stderr) => {
    const out = String(stdout || '').trim();
    if (err || !out || /Failed to authenticate|OAuth/i.test(out + stderr)) {
      chatAdd({ key, from: 'agent', text: quickReply(key) });
    } else {
      chatAdd({ key, from: 'agent', text: out });
    }
  }).stdin.end(prompt);
}

// ---------- meeting room ----------
// meeting.jsonl: {ts, from:'user'|'agent'|'system', agent?, text, kind?:'minutes'}
// meeting-actions.json: the owner's change requests captured in meetings, for the main session to apply.
const MEET = path.join(DATA, 'meeting.jsonl');
const ACTIONS = path.join(DATA, 'meeting-actions.json');
let meetingBusy = false;
function meetAll() { try { return fs.readFileSync(MEET, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }
function meetAdd(m) { fs.appendFileSync(MEET, JSON.stringify({ ts: new Date().toISOString(), ...m }) + '\n'); }
function actionsAll() { try { return JSON.parse(fs.readFileSync(ACTIONS, 'utf8')); } catch { return []; } }
function actionsAdd(list) {
  const cur = actionsAll();
  for (const t of list) if (t && !cur.some((x) => x.text === t)) cur.push({ ts: new Date().toISOString(), text: String(t).slice(0, 400), status: 'open' });
  fs.writeFileSync(ACTIONS, JSON.stringify(cur, null, 2));
}
function teamDigest() {
  const s = state();
  const out = [];
  for (const key of Object.keys(TITLES)) {
    const mine = s.agents.filter((a) => roleKey(a.label) === key);
    const a = mine[mine.length - 1];
    const st = !a || a.status === 'failed' ? 'waiting' : a.status;
    const rep = a && a.report ? JSON.stringify(a.report).slice(0, 1800) : '';
    const recent = a ? a.events.slice(-12).map((e) => (e.kind === 'say' ? 'said: ' + e.text : e.verb + ': ' + e.text)).join(' | ') : '';
    out.push(`## ${key} — ${TITLES[key]}\nstatus=${st}; files=${a ? a.files.join(', ') : ''}\nrecent: ${recent.slice(0, 900)}\n${rep ? 'report: ' + rep : ''}`);
  }
  return out.join('\n\n');
}
function runClaude(prompt, cb) {
  execFile('claude', ['-p', '--model', 'sonnet', '--tools', '', '--no-session-persistence', '--output-format', 'text'],
    { timeout: 180000, maxBuffer: 1 << 21, cwd: DATA, env: CLEAN_ENV }, (err, stdout, stderr) => {
      const out = String(stdout || '').trim();
      cb(err || !out || /Failed to authenticate|OAuth/i.test(out + stderr) ? null : out);
    }).stdin.end(prompt);
}
function parseJson(text) {
  const m = /\{[\s\S]*\}/.exec(text || '');
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
function meetingAsk(question) {
  meetingBusy = true;
  const thread = meetAll().filter((m) => m.kind !== 'minutes').slice(-16)
    .map((m) => (m.from === 'user' ? 'Owner' : m.from === 'agent' ? (m.agent || 'team') : 'note') + ': ' + m.text).join('\n');
  const prompt = `You run a team meeting of ${TEAM_NAME} inside the virtual office. The owner is in the meeting room.
Team members (key — who):\n${Object.entries(TITLES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}
Rules: answer in ${LANG}, first person per speaker, short and concrete (each reply max ~70 words).
${RULES}
Only the 1 to 4 members the question concerns speak, most relevant first. Base every claim ONLY on the team state below; a member who has not started says so.
Members cannot change their running task mid-way: if the owner asks for a change or a new requirement, the most relevant member confirms it is recorded for the next fix round, and you add it to action_items as one clear instruction in English.
Return ONLY JSON: {"replies":[{"key":"<member key>","text":"<reply in ${LANG}>"}],"action_items":["..."]}
--- TEAM STATE ---
${teamDigest().slice(0, 16000)}
--- CONTRACT (excerpt) ---
${(() => { try { return fs.readFileSync(CONTRACT, 'utf8').slice(0, 5000); } catch { return '(not written yet)'; } })()}
--- MEETING SO FAR ---
${thread}
Owner: ${question}`;
  runClaude(prompt, (out) => {
    const j = parseJson(out);
    if (j && Array.isArray(j.replies) && j.replies.length) {
      for (const r of j.replies.slice(0, 4)) if (TITLES[r.key] && r.text) meetAdd({ from: 'agent', agent: r.key, text: String(r.text).slice(0, 1200) });
      if (Array.isArray(j.action_items) && j.action_items.length) {
        actionsAdd(j.action_items);
        meetAdd({ from: 'system', text: 'سُجّل في قائمة المهام: ' + j.action_items.length + ' طلب للجولة القادمة.' });
      }
    } else {
      // no CLI: each member who has started gives the status from his own work log
      const s = state();
      const keys = Object.keys(TITLES).filter((k) => s.agents.some((a) => roleKey(a.label) === k && a.status !== 'failed'));
      for (const k of keys.slice(0, 4)) meetAdd({ from: 'agent', agent: k, text: quickReply(k).replace(/\n?سأرسل لك رداً أوفى على سؤالك بعد قليل\.$/, '') });
    }
    meetingBusy = false;
  });
}
function meetingMinutes() {
  meetingBusy = true;
  const thread = meetAll().filter((m) => m.kind !== 'minutes').slice(-60)
    .map((m) => (m.from === 'user' ? 'المالك' : m.from === 'agent' ? (String(TITLES[m.agent] || m.agent).split('،')[0]) : 'ملاحظة') + ': ' + m.text).join('\n');
  const prompt = `Write the minutes of this meeting of ${TEAM_NAME} in ${LANG}, plain text (no markdown headings, no emojis), at most 180 words:
1) what was discussed, 2) decisions, 3) open requests from the owner with the member responsible.
${RULES}
Open action items already recorded: ${JSON.stringify(actionsAll().filter((a) => a.status === 'open').map((a) => a.text))}
--- MEETING ---
${thread || '(no messages yet)'}`;
  runClaude(prompt, (out) => {
    const text = out || 'لم يمكن كتابة المحضر الآن. ' + (actionsAll().length ? 'الطلبات المسجلة: ' + actionsAll().map((a) => a.text).join(' | ') : 'لا طلبات مسجلة.');
    meetAdd({ from: 'system', kind: 'minutes', text });
    try { fs.writeFileSync(path.join(DATA, 'meeting-minutes.md'), text + '\n'); } catch {}
    meetingBusy = false;
  });
}
function meetingRoute(req, res) {
  const u = new URL(req.url, 'http://x');
  const json = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET') return json({ messages: meetAll().slice(-80), actions: actionsAll(), busy: meetingBusy });
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 20000) req.destroy(); });
  req.on('end', () => {
    let m = {}; try { m = JSON.parse(body || '{}'); } catch {}
    if (meetingBusy) return json({ error: 'busy' }, 409);
    if (u.pathname === '/meeting/minutes') { meetingMinutes(); return json({ ok: true }); }
    const text = String(m.text || '').trim().slice(0, 2000);
    if (!text) return json({ error: 'empty' }, 400);
    meetAdd({ from: 'user', text });
    meetingAsk(text);
    json({ ok: true });
  });
}

// ---------- work management (team.json) ----------
// The owner manages the team from the office: change a member's task, or replace the member
// (new name, title, method). Every change is also queued as an order for the main session,
// which runs the work through that member (agents labelled task:<key>:<order id>) so it shows at his desk.
const TEAM = path.join(DATA, 'team.json');
// The three core roles always exist; builders come from office.config.json "members"
// (or team.json once the owner edits the team). At most 5 builders get a desk.
const CORE_TEAM = {
  architect: { name: 'Architect', title: 'Architect', method: 'Reads the request and the code, writes the shared contract (data, interfaces, who owns which file) before anyone builds', task: 'Write the contract' },
  tester: { name: 'Tester', title: 'Tester', method: 'Reads everyone\'s work, runs the tests on staging only, files every issue with a severity and an owner', task: 'Test what was built' },
  arbiter: { name: 'Judge', title: 'Judge', method: 'Reads the builders\' reports and the test report, rules whether the work is ready, sends real fixes back for another round', task: 'Rule on readiness' },
};
const DEFAULT_TEAM = { ...(CFG.members || {}) };
for (const k of Object.keys(CORE_TEAM)) DEFAULT_TEAM[k] = { ...CORE_TEAM[k], ...(DEFAULT_TEAM[k] || {}) };
function teamAll() {
  let t = {};
  try { t = JSON.parse(fs.readFileSync(TEAM, 'utf8')); } catch {}
  t.members = t.members || {};
  for (const k of Object.keys(DEFAULT_TEAM)) t.members[k] = { ...DEFAULT_TEAM[k], ...(t.members[k] || {}) };
  t.orders = t.orders || [];
  return t;
}
function teamSave(t) { fs.writeFileSync(TEAM, JSON.stringify(t, null, 2)); syncTitles(t); }
function syncTitles(t) {
  t = t || teamAll();
  for (const [k, m] of Object.entries(t.members)) TITLES[k] = `${m.name}، ${m.title}. مهمته الحالية: ${m.task}. آليته: ${m.method}`;
}
syncTitles();

// Every Claude Code session of this project is a line of coding work the owner can see.
const sessCache = {};
function readTail(file, size, bytes) {
  const n = Math.min(bytes, size), buf = Buffer.alloc(n), fd = fs.openSync(file, 'r');
  fs.readSync(fd, buf, 0, n, size - n); fs.closeSync(fd);
  return buf.toString('utf8').split('\n').slice(1);
}
function sessions() {
  let names = [];
  try { names = fs.readdirSync(PROJ).filter((n) => n.endsWith('.jsonl')); } catch { return []; }
  const out = [];
  for (const n of names) {
    const f = path.join(PROJ, n);
    let st; try { st = fs.statSync(f); } catch { continue; }
    if (Date.now() - st.mtimeMs > 48 * 3600e3) continue;
    let c = sessCache[f];
    if (!c || c.mtime !== st.mtimeMs) {
      c = sessCache[f] = { mtime: st.mtimeMs, title: (c && c.title) || '', last: null, lastTs: null, said: '' };
      for (const l of readTail(f, st.size, 768 * 1024).reverse()) {
        let d; try { d = JSON.parse(l); } catch { continue; }
        if (d.type === 'custom-title' && d.customTitle && !c.ctitle) c.ctitle = d.customTitle;
        if (d.type === 'ai-title' && d.aiTitle && !c.atitle) c.atitle = d.aiTitle;
        if (d.timestamp && !c.lastTs) c.lastTs = d.timestamp;
        if (d.type === 'assistant' && d.message && Array.isArray(d.message.content)) {
          for (const b of d.message.content) {
            if (!c.last && b.type === 'tool_use' && !/^mcp__ccd_turn|^mcp__ccd_session/.test(b.name)) {
              c.last = describe(b.name, b.input);
              const mcp = /^mcp__([^_]+(?:_[^_]+)*)__/.exec(b.name);
              if (mcp) c.last = { verb: 'other', text: /Browser|chrome/i.test(b.name) ? 'المتصفح (فحص الصفحات)' : /terminal/i.test(b.name) ? 'الطرفية' : /figma/i.test(b.name) ? 'Figma' : mcp[1] };
            }
            if (!c.said && b.type === 'text' && b.text && b.text.trim()) c.said = short(b.text, 300);
          }
        }
      }
      c.title = c.ctitle || c.atitle || c.title || n.slice(0, 8);
    }
    const idle = Date.now() - st.mtimeMs;
    out.push({ id: 'local_' + n.replace(/\.jsonl$/, ''), title: c.title, status: idle < 120e3 ? 'working' : 'idle', idleMin: Math.round(idle / 60000), lastTs: c.lastTs, last: c.last, said: c.said, main: !!CFG.mainSession && n.startsWith(CFG.mainSession) });
  }
  return out.sort((a, b) => a.idleMin - b.idleMin);
}
function teamRoute(req, res) {
  const u = new URL(req.url, 'http://x');
  const json = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET') { const t = teamAll(); return json({ config: { title: CFG.title || '', product: CFG.product || '', meetingTitle: CFG.meetingTitle || '' }, members: t.members, orders: t.orders.slice(-60), sessions: sessions() }); }
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 20000) req.destroy(); });
  req.on('end', () => {
    let m = {}; try { m = JSON.parse(body || '{}'); } catch {}
    const t = teamAll();
    const clip = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
    if (u.pathname === '/team/order') {
      const key = String(m.key || ''), kind = m.kind === 'replace' ? 'replace' : 'task';
      const mem = t.members[key];
      if (!mem) return json({ error: 'unknown member' }, 400);
      const before = { ...mem };
      if (kind === 'task') {
        const text = clip(m.text, 1500);
        if (!text) return json({ error: 'empty' }, 400);
        mem.task = text;
        if (clip(m.method, 600)) mem.method = clip(m.method, 600);
      } else {
        for (const f of ['name', 'title', 'method', 'task']) { const v = clip(m[f], f === 'name' ? 40 : f === 'title' ? 80 : 1500); if (v) mem[f] = v; }
      }
      mem.since = new Date().toISOString();
      const id = 'o' + (t.orders.reduce((x, o) => Math.max(x, +String(o.id).slice(1) || 0), 0) + 1);
      t.orders.push({ id, ts: mem.since, kind, key, before: { name: before.name, title: before.title, task: before.task }, after: { name: mem.name, title: mem.title, task: mem.task, method: mem.method }, status: 'new', note: '' });
      teamSave(t);
      return json({ ok: true, id });
    }
    if (u.pathname === '/team/order-status') { // written by the main session
      const o = t.orders.find((x) => x.id === m.id);
      if (!o) return json({ error: 'unknown order' }, 404);
      if (['new', 'accepted', 'working', 'done', 'declined'].includes(m.status)) o.status = m.status;
      if (m.note !== undefined) o.note = clip(m.note, 600);
      o.updated = new Date().toISOString();
      teamSave(t);
      return json({ ok: true });
    }
    json({ error: 'not found' }, 404);
  });
}

http.createServer((req, res) => {
  if (req.url.startsWith('/team')) return teamRoute(req, res);
  if (req.url.startsWith('/chat')) {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      const key = u.searchParams.get('key');
      return res.end(JSON.stringify(chatAll().filter((m) => !key || m.key === key)));
    }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 20000) req.destroy(); });
    return req.on('end', () => {
      let m = {}; try { m = JSON.parse(body); } catch {}
      const key = String(m.key || ''), text = String(m.text || '').trim().slice(0, 2000);
      if (!TITLES[key] || !text) { res.writeHead(400); return res.end('bad'); }
      if (u.pathname === '/chat/reply') chatAdd({ key, from: 'agent', text }); // answer written by the main session
      else { chatAdd({ key, from: 'user', text }); reply(key, text); }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}');
    });
  }
  if (req.url.startsWith('/meeting')) return meetingRoute(req, res);
  if (req.url.startsWith('/screen')) {
    // the real screen of one employee: latest tool calls with their actual contents
    const key = new URL(req.url, 'http://x').searchParams.get('key');
    state();
    const out = [];
    for (const n of Object.keys(cache)) {
      const meta = (() => { try { return JSON.parse(fs.readFileSync(n.replace(/\.jsonl$/, '.meta.json'), 'utf8')); } catch { return {}; } })();
      if (roleKey(meta.description || '') !== key) continue;
      for (const r of cache[n].rich) out.push({ ...r, shift: meta.description });
    }
    out.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(out.slice(-40)));
  }
  if (req.url.startsWith('/state')) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(state()));
  }
  if (req.url.startsWith('/contract')) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    try { return res.end(fs.readFileSync(CONTRACT, 'utf8')); } catch { return res.end('العقد لم يُكتب بعد.'); }
  }
  const asset = /^\/(logo|logo-white|mark)\.svg$/.exec(req.url.split('?')[0]);
  if (asset) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=3600' });
    const own = CFG.logos && CFG.logos[asset[1]] && path.resolve(PROJECT_DIR, CFG.logos[asset[1]]);
    try { return res.end(fs.readFileSync(own || path.join(__dirname, 'assets', asset[1] + '.svg'))); } catch { return res.end('<svg xmlns="http://www.w3.org/2000/svg"/>'); }
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(PAGE));
}).listen(PORT, '127.0.0.1', () => console.log(`office on http://localhost:${PORT}  (project ${PROJECT_DIR}, data ${DATA})`));
