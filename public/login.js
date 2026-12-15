const role = location.pathname.startsWith('/admin/') ? 'admin' : 'employee';
document.title = `${role === 'admin' ? 'Admin' : 'Employee'} login | DeskFlow`;
document.querySelector('#login-title').textContent = role === 'admin' ? 'Admin login' : 'Employee login';
document.querySelector('#login-intro').textContent = role === 'admin' ? 'Sign in to manage support requests.' : 'Sign in to request and track support.';
document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault(); const error = document.querySelector('#error'); error.textContent = '';
  const button = event.currentTarget.querySelector('button'); button.disabled = true;
  try {
    const csrf = await (await fetch('/api/csrf')).json();
    const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf.csrfToken }, body: JSON.stringify({ username: document.querySelector('#username').value, password: document.querySelector('#password').value, role }) });
    const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Unable to sign in.');
    location.assign(role === 'admin' ? '/admin/dashboard' : '/user/dashboard');
  } catch (err) { error.textContent = err.message || 'Unable to connect. Please try again.'; button.disabled = false; }
});
