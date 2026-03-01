export function getWebUI(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Claude Agent Service</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'SF Mono', 'Cascadia Code', 'Fira Code', monospace; background: #0d1117; color: #c9d1d9; min-height: 100vh; }
  a { color: #58a6ff; text-decoration: none; }
  .container { max-width: 1200px; margin: 0 auto; padding: 16px; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #21262d; margin-bottom: 16px; }
  header h1 { font-size: 18px; color: #f0f6fc; }
  .health { font-size: 12px; padding: 4px 10px; border-radius: 12px; }
  .health.ok { background: #0d3320; color: #3fb950; }
  .health.down { background: #3d1117; color: #f85149; }

  /* Form */
  .form-card { background: #161b22; border: 1px solid #21262d; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
  .form-row { display: flex; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
  .form-group { display: flex; flex-direction: column; gap: 4px; }
  .form-group.grow { flex: 1; min-width: 200px; }
  label { font-size: 12px; color: #8b949e; text-transform: uppercase; letter-spacing: 0.5px; }
  select, input, textarea { background: #0d1117; border: 1px solid #30363d; color: #c9d1d9; font-family: inherit; font-size: 13px; padding: 8px 10px; border-radius: 6px; outline: none; }
  select:focus, input:focus, textarea:focus { border-color: #58a6ff; }
  textarea { resize: vertical; min-height: 60px; }
  .form-actions { display: flex; gap: 12px; align-items: center; }
  .check-label { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #8b949e; cursor: pointer; }
  .check-label input { width: auto; }
  button { background: #238636; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-family: inherit; font-size: 13px; cursor: pointer; font-weight: 600; }
  button:hover { background: #2ea043; }
  button.cancel { background: #da3633; }
  button.cancel:hover { background: #f85149; }
  button:disabled { opacity: 0.5; cursor: not-allowed; }

  /* Task list */
  .panel { background: #161b22; border: 1px solid #21262d; border-radius: 8px; margin-bottom: 16px; }
  .panel-header { padding: 12px 16px; border-bottom: 1px solid #21262d; font-size: 13px; color: #8b949e; display: flex; justify-content: space-between; align-items: center; }
  .task-row { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 1px solid #21262d; cursor: pointer; font-size: 13px; transition: background 0.1s; }
  .task-row:last-child { border-bottom: none; }
  .task-row:hover { background: #1c2128; }
  .task-row.active { background: #1c2128; border-left: 3px solid #58a6ff; }
  .task-id { color: #8b949e; font-size: 11px; width: 80px; flex-shrink: 0; }
  .badge { font-size: 11px; padding: 2px 8px; border-radius: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.3px; flex-shrink: 0; }
  .badge.coding { background: #1f2d5c; color: #79c0ff; }
  .badge.deploy { background: #2d1f5c; color: #bc8cff; }
  .badge.analyze, .badge.orchestrate { background: #1f3d2d; color: #7ee787; }
  .badge.queued { background: #272c33; color: #8b949e; }
  .badge.running { background: #0c2d6b; color: #58a6ff; }
  .badge.completed { background: #0d3320; color: #3fb950; }
  .badge.failed { background: #3d1117; color: #f85149; }
  .badge.cancelled { background: #3d2e00; color: #d29922; }
  .task-prompt { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #c9d1d9; }
  .task-time { color: #484f58; font-size: 11px; flex-shrink: 0; }
  .empty { padding: 32px; text-align: center; color: #484f58; font-size: 13px; }

  /* Stream viewer */
  .stream-header { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #21262d; }
  .stream-title { font-size: 13px; color: #f0f6fc; }
  .stream-body { padding: 12px 16px; max-height: 500px; overflow-y: auto; font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
  .stream-body .ev { margin-bottom: 6px; }
  .stream-body .ev-type { color: #8b949e; }
  .stream-body .ev-data { color: #c9d1d9; }
  .stream-body .ev-result { color: #3fb950; }
  .stream-body .ev-error { color: #f85149; }
  .stream-body .ev-assistant { color: #d2a8ff; }

  .columns { display: flex; gap: 16px; }
  .col-left { flex: 1; min-width: 0; }
  .col-right { flex: 1; min-width: 0; }
  @media (max-width: 800px) { .columns { flex-direction: column; } }
</style>
</head>
<body>
<div class="container">
  <header>
    <h1>Claude Agent Service</h1>
    <span id="health" class="health down">checking...</span>
  </header>

  <div class="form-card">
    <form id="taskForm">
      <div class="form-row">
        <div class="form-group">
          <label>Type</label>
          <select id="fType">
            <option value="coding">coding</option>
            <option value="deploy">deploy</option>
            <option value="analyze">analyze</option>
            <option value="orchestrate">orchestrate</option>
          </select>
        </div>
        <div class="form-group grow">
          <label>Working Directory</label>
          <input id="fCwd" type="text" value="/opt/apps" placeholder="/opt/apps">
        </div>
        <div class="form-actions" style="align-self:flex-end">
          <label class="check-label"><input type="checkbox" id="fStream"> Stream</label>
          <button type="submit">Submit Task</button>
        </div>
      </div>
      <div class="form-group">
        <label>Prompt</label>
        <textarea id="fPrompt" rows="3" placeholder="Describe what you want the agent to do..."></textarea>
      </div>
    </form>
  </div>

  <div class="columns">
    <div class="col-left">
      <div class="panel">
        <div class="panel-header">
          <span>Tasks</span>
          <span id="taskCount">0</span>
        </div>
        <div id="taskList"><div class="empty">No tasks yet</div></div>
      </div>
    </div>
    <div class="col-right">
      <div class="panel" id="streamPanel" style="display:none">
        <div class="stream-header">
          <span class="stream-title" id="streamTitle">Task Output</span>
          <button class="cancel" id="cancelBtn" style="display:none" onclick="cancelTask()">Cancel</button>
        </div>
        <div class="stream-body" id="streamBody"></div>
      </div>
      <div class="panel" id="noStream">
        <div class="empty">Click a task to view its output</div>
      </div>
    </div>
  </div>
</div>

<script>
const $ = s => document.querySelector(s);
let activeSrc = null;
let activeTaskId = null;

// Health check
async function checkHealth() {
  try {
    const r = await fetch('/health');
    const d = await r.json();
    const el = $('#health');
    el.textContent = 'online · ' + Math.floor(d.uptime) + 's';
    el.className = 'health ok';
  } catch {
    const el = $('#health');
    el.textContent = 'offline';
    el.className = 'health down';
  }
}
checkHealth();
setInterval(checkHealth, 10000);

// Task list
async function loadTasks() {
  try {
    const r = await fetch('/tasks?limit=50');
    const tasks = await r.json();
    $('#taskCount').textContent = tasks.length;
    if (!tasks.length) {
      $('#taskList').innerHTML = '<div class="empty">No tasks yet</div>';
      return;
    }
    $('#taskList').innerHTML = tasks.map(t => {
      const id = t.id.slice(0, 8);
      const prompt = (t.prompt || '').slice(0, 80);
      const time = new Date(t.created_at).toLocaleTimeString();
      const cls = t.id === activeTaskId ? ' active' : '';
      return '<div class="task-row' + cls + '" onclick="viewTask(\\'' + t.id + '\\')">' +
        '<span class="task-id">' + id + '</span>' +
        '<span class="badge ' + t.type + '">' + t.type + '</span>' +
        '<span class="badge ' + t.status + '">' + t.status + '</span>' +
        '<span class="task-prompt">' + esc(prompt) + '</span>' +
        '<span class="task-time">' + time + '</span>' +
        '</div>';
    }).join('');
  } catch {}
}
loadTasks();
setInterval(loadTasks, 5000);

function esc(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// Submit task
$('#taskForm').addEventListener('submit', async e => {
  e.preventDefault();
  const body = {
    type: $('#fType').value,
    prompt: $('#fPrompt').value,
    cwd: $('#fCwd').value,
    stream: $('#fStream').checked,
  };
  if (!body.prompt.trim()) return;
  try {
    const r = await fetch('/task', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    $('#fPrompt').value = '';
    loadTasks();
    if (d.id) viewTask(d.id);
  } catch (err) {
    alert('Failed: ' + err.message);
  }
});

// View task stream
async function viewTask(id) {
  activeTaskId = id;
  if (activeSrc) { activeSrc.close(); activeSrc = null; }

  $('#noStream').style.display = 'none';
  $('#streamPanel').style.display = 'block';
  $('#streamTitle').textContent = 'Task ' + id.slice(0, 8);
  $('#streamBody').innerHTML = '<div class="ev"><span class="ev-type">connecting...</span></div>';

  // First get current status
  try {
    const r = await fetch('/task/' + id);
    const task = await r.json();
    $('#cancelBtn').style.display = (task.status === 'running' || task.status === 'queued') ? '' : 'none';

    if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
      const cls = task.status === 'completed' ? 'ev-result' : 'ev-error';
      $('#streamBody').innerHTML =
        '<div class="ev"><span class="ev-type">[' + task.status + ']</span></div>' +
        '<div class="ev"><span class="' + cls + '">' + esc(task.result || task.error || '(no output)') + '</span></div>';
      loadTasks();
      return;
    }
  } catch {}

  // Stream SSE
  const src = new EventSource('/task/' + id + '/stream');
  activeSrc = src;
  $('#streamBody').innerHTML = '';

  src.onmessage = e => {
    try {
      const ev = JSON.parse(e.data);
      const div = document.createElement('div');
      div.className = 'ev';
      if (ev.type === 'result') {
        const d = ev.data || {};
        if (d.subtype === 'success') {
          div.innerHTML = '<span class="ev-type">[done]</span> <span class="ev-result">' + esc(String(d.result || '')) + '</span>';
        } else {
          div.innerHTML = '<span class="ev-type">[error]</span> <span class="ev-error">' + esc(JSON.stringify(d.errors || d)) + '</span>';
        }
        $('#cancelBtn').style.display = 'none';
        src.close();
        loadTasks();
      } else if (ev.type === 'assistant') {
        div.innerHTML = '<span class="ev-assistant">' + esc(JSON.stringify(ev.data?.content || ev.data)) + '</span>';
      } else if (ev.type === 'error' || ev.type === 'cancelled') {
        div.innerHTML = '<span class="ev-error">[' + ev.type + '] ' + esc(JSON.stringify(ev.data)) + '</span>';
        $('#cancelBtn').style.display = 'none';
        src.close();
        loadTasks();
      } else {
        div.innerHTML = '<span class="ev-type">[' + ev.type + ']</span> <span class="ev-data">' + esc(JSON.stringify(ev.data)) + '</span>';
      }
      const body = $('#streamBody');
      body.appendChild(div);
      body.scrollTop = body.scrollHeight;
    } catch {}
  };
  src.onerror = () => {
    src.close();
    const div = document.createElement('div');
    div.className = 'ev';
    div.innerHTML = '<span class="ev-type">[stream closed]</span>';
    $('#streamBody').appendChild(div);
    loadTasks();
  };
}

async function cancelTask() {
  if (!activeTaskId) return;
  try {
    await fetch('/task/' + activeTaskId + '/cancel', { method: 'POST' });
    $('#cancelBtn').style.display = 'none';
    loadTasks();
  } catch {}
}
</script>
</body>
</html>`;
}
