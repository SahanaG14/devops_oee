const isAdmin = location.pathname.startsWith('/admin/');
const role = isAdmin ? 'admin' : 'employee';
const state = { user: null, tickets: [], csrf: '', page: 'home', selected: null, search: '', filter: 'All' };
const app = document.querySelector('#app');
const nav = document.querySelector('#side-nav');
const errorBox = document.querySelector('#error');
const notice = document.querySelector('#notice');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const statusList = ['Submitted', 'Seen', 'Pending', 'In Progress', 'Resolved'];
const badge = (value) => `<span class="tag ${esc(String(value).toLowerCase().replace(/\s+/g, '-'))}">${esc(value)}</span>`;
const date = (value) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
async function api(url, options = {}) {
  const headers = { ...options.headers };
  if (options.method && options.method !== 'GET') { headers['X-CSRF-Token'] = state.csrf; headers['Content-Type'] = 'application/json'; }
  const response = await fetch(url, { ...options, headers });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
function showError(err) { errorBox.textContent = err.message || 'Something went wrong.'; }
function say(message) { notice.textContent = message; notice.hidden = false; setTimeout(() => { notice.hidden = true; }, 6000); }
async function refresh() { state.tickets = (await api('/api/tickets')).tickets; }
function navigation() {
  const links = isAdmin ? [['home', '◫', 'Home'], ['tickets', '▤', 'View Tickets'], ['resolve', '✓', 'Resolve Tickets']] : [['home', '◫', 'Home'], ['raise', '+', 'Raise Ticket'], ['tickets', '▤', 'Track Ticket']];
  nav.innerHTML = links.map(([page, icon, label]) => `<button class="side-link ${state.page === page ? 'active' : ''}" data-page="${page}"><span class="nav-icon">${icon}</span>${label}</button>`).join('');
  nav.querySelectorAll('[data-page]').forEach((el) => el.addEventListener('click', () => go(el.dataset.page)));
}
function go(page) { state.page = page; state.search = ''; state.filter = 'All'; errorBox.textContent = ''; notice.hidden = true; render(); }
function header(kicker, title, subtitle, right = '') { return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${subtitle}</p></div>${right}</div>`; }
function stats() {
  const t = state.tickets; const items = isAdmin ? [['Total tickets', t.length, '▤'], ['Pending', t.filter(x => ['Submitted', 'Seen', 'Pending'].includes(x.status)).length, '◷'], ['In progress', t.filter(x => x.status === 'In Progress').length, '↗'], ['Resolved', t.filter(x => x.status === 'Resolved').length, '✓']] : [['Total tickets', t.length, '▤'], ['Open tickets', t.filter(x => x.status !== 'Resolved').length, '◷'], ['Resolved tickets', t.filter(x => x.status === 'Resolved').length, '✓']];
  return `<div class="stats">${items.map(([label, number, icon]) => `<div class="stat"><div class="stat-top"><span>${label}</span><i>${icon}</i></div><strong>${number}</strong><small>Tickets</small></div>`).join('')}</div>`;
}
function home() {
  const label = isAdmin ? 'Manage your support queue' : 'How can we help today?';
  const text = isAdmin ? 'Review requests, update progress, and keep employees informed.' : 'Submit a request and see updates from your IT team in one place.';
  return header('YOUR WORKSPACE', `Welcome back, ${esc(state.user.username)}.`, 'Here’s an overview of your helpdesk activity.') + stats() + `<section class="callout"><div><div class="eyebrow">${isAdmin ? 'SUPPORT QUEUE' : 'NEED A HAND?'}</div><h2>${label}</h2><p>${text}</p><button class="button primary" data-go="${isAdmin ? 'tickets' : 'raise'}">${isAdmin ? 'View tickets' : 'Raise a ticket'} <span>→</span></button></div><div class="callout-art">✳</div></section><div class="section-heading"><div><h2>Recent tickets</h2><p>Your latest activity, at a glance.</p></div><button class="text-button" data-go="tickets">View all →</button></div>${table(state.tickets.slice(0, 4), true)}`;
}
function raise() { return header('NEW REQUEST', 'Raise a ticket', 'Tell us what’s going on and we’ll help you get back on track.') + `<section class="panel form-panel"><div class="panel-heading"><div><h2>Issue details</h2><p>Fields marked with * are required.</p></div></div><form id="ticket-form"><div class="form-grid"><label>Employee name *<input name="employeeName" required maxlength="100" placeholder="Your full name"></label><label>Department *<input name="department" required maxlength="100" placeholder="e.g. Operations"></label><label>Issue category *<select name="category" required><option value="">Select a category</option>${['Hardware','Software','Network/Wi-Fi','Account Access','Other'].map(x=>`<option>${x}</option>`).join('')}</select></label><label>Priority *<select name="priority" required><option value="">Select priority</option><option>Low</option><option>Medium</option><option>High</option></select></label><label class="wide">Issue title *<input name="title" required maxlength="150" placeholder="A short summary of the issue"></label><label class="wide">Issue description *<textarea name="description" required maxlength="3000" rows="5" placeholder="Tell us what happened and any steps you’ve already tried"></textarea></label></div><div class="form-actions"><button type="button" class="button outline" data-go="home">Cancel</button><button class="button primary" type="submit">Submit ticket <span>→</span></button></div></form></section>`; }
function table(tickets, compact = false) {
  if (!tickets.length) return '<div class="empty"><span>▤</span><strong>No tickets to show</strong><p>When requests are available, they’ll appear here.</p></div>';
  return `<div class="table-wrap"><table><thead><tr><th>Ticket / issue</th>${isAdmin ? '<th>Employee</th>' : ''}<th>Category</th><th>Priority</th><th>Submitted</th><th>Status</th>${isAdmin ? '<th></th>' : '<th>Admin remarks</th>'}</tr></thead><tbody>${tickets.map(t => `<tr><td><strong>${esc(t.title)}</strong><small class="ticket-id">${esc(t.ticketId)}</small>${isAdmin && !compact ? `<small>${esc(t.description)}</small>` : ''}</td>${isAdmin ? `<td>${esc(t.employeeName)}<small>${esc(t.department)} · ${esc(t.ownerUsername)}</small></td>` : ''}<td>${esc(t.category)}</td><td>${badge(t.priority)}</td><td>${esc(date(t.createdAt))}</td><td>${badge(t.status)}</td>${isAdmin ? `<td><button class="text-button" data-manage="${esc(t.ticketId)}">Manage →</button></td>` : `<td>${esc(t.remarks || '—')}</td>`}</tr>`).join('')}</tbody></table></div>`;
}
function ticketList() { return header(isAdmin ? 'SUPPORT QUEUE' : 'YOUR REQUESTS', isAdmin ? (state.page === 'resolve' ? 'Resolve tickets' : 'View tickets') : 'Track tickets', isAdmin ? 'Review and manage requests from employees.' : 'Follow the progress of your support requests.', '<button class="button outline" id="refresh">↻ &nbsp; Refresh</button>') + `<section class="panel"><div class="toolbar"><label class="search"><span>⌕</span><input id="search" placeholder="Search tickets" aria-label="Search tickets" value="${esc(state.search)}"></label><select id="filter" aria-label="Filter by status"><option>All</option>${statusList.map(x=>`<option ${state.filter === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div><div id="table-content">${filteredTable()}</div></section>`; }
function filteredTable() { const q = state.search.toLowerCase(); return table(state.tickets.filter(t => (state.filter === 'All' || t.status === state.filter) && [t.ticketId,t.title,t.category,t.employeeName,t.department,t.description,t.ownerUsername].some(x=>String(x || '').toLowerCase().includes(q)))); }
function manage() {
  const t = state.tickets.find(x => x.ticketId === state.selected); if (!t) return ticketList();
  return header('TICKET MANAGEMENT', 'Manage ticket', `Review the request and share an update with the employee.`, '<button class="button outline" data-go="tickets">← All tickets</button>') + `<section class="panel manage"><div><span class="ticket-id">${esc(t.ticketId)}</span><h2>${esc(t.title)}</h2><p>${badge(t.status)} ${badge(t.priority)}</p><dl><dt>Employee</dt><dd>${esc(t.employeeName)} · ${esc(t.department)}</dd><dt>Category</dt><dd>${esc(t.category)}</dd><dt>Submitted</dt><dd>${esc(date(t.createdAt))}</dd><dt>Description</dt><dd class="description">${esc(t.description)}</dd></dl></div><form id="manage-form"><h2>Resolution details</h2><p>Updates are visible to the employee.</p><label>Status<select name="status">${statusList.map(x=>`<option ${t.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label>Administrator remarks<textarea name="remarks" maxlength="2000" rows="6" placeholder="Add an update or resolution details">${esc(t.remarks)}</textarea></label><button class="button primary" type="submit">Save changes <span>→</span></button></form></section>`;
}
function render() {
  navigation(); document.querySelector('#breadcrumb').textContent = `Workspace / ${state.page === 'home' ? 'Overview' : state.page === 'raise' ? 'Raise ticket' : state.page === 'manage' ? 'Manage ticket' : isAdmin ? 'Tickets' : 'Track tickets'}`;
  app.innerHTML = state.page === 'home' ? home() : state.page === 'raise' ? raise() : state.page === 'manage' ? manage() : ticketList();
  app.querySelectorAll('[data-go]').forEach(el=>el.addEventListener('click',()=>go(el.dataset.go)));
  app.querySelectorAll('[data-manage]').forEach(el=>el.addEventListener('click',()=>{ state.selected = el.dataset.manage; state.page = 'manage'; render(); }));
  const form = document.querySelector('#ticket-form'); if (form) form.addEventListener('submit', async e=>{ e.preventDefault(); try { const result = await api('/api/tickets',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form)))}); await refresh(); go('tickets'); say(`Ticket ${result.ticket.ticketId} submitted successfully.`); } catch(err){ showError(err); } });
  const manageForm = document.querySelector('#manage-form'); if (manageForm) manageForm.addEventListener('submit',async e=>{e.preventDefault();try { await api(`/api/tickets/${encodeURIComponent(state.selected)}`,{method:'PATCH',body:JSON.stringify(Object.fromEntries(new FormData(manageForm)))}); await refresh(); go('tickets'); say('Ticket updated successfully.'); }catch(err){showError(err);} });
  const search = document.querySelector('#search'); const filter = document.querySelector('#filter');
  const updateTable = () => { document.querySelector('#table-content').innerHTML = filteredTable(); app.querySelectorAll('[data-manage]').forEach(el=>el.addEventListener('click',()=>{state.selected=el.dataset.manage;state.page='manage';render();})); };
  if (search) search.addEventListener('input', e=>{state.search=e.target.value;updateTable();});
  if (filter) filter.addEventListener('change',e=>{state.filter=e.target.value;updateTable();});
  const reload = document.querySelector('#refresh'); if (reload) reload.addEventListener('click',async()=>{try{await refresh();render();say('Tickets refreshed.');}catch(err){showError(err);}});
}
document.querySelector('#logout').addEventListener('click', async()=>{try{await api('/api/logout',{method:'POST'});location.assign('/');}catch(err){showError(err);}});
(async()=>{try{ state.csrf=(await api('/api/csrf')).csrfToken; state.user=(await api('/api/me')).user; if(state.user.role!==role) throw new Error('Access denied.'); document.querySelector('#profile-name').textContent=state.user.username;document.querySelector('#avatar').textContent=state.user.username[0].toUpperCase();document.querySelector('#profile-role').textContent=isAdmin?'Administrator':'Employee';await refresh();render();}catch(err){if(!state.user) location.assign(isAdmin?'/admin/login':'/user/login');else showError(err);}})();
