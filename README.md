# DeskFlow – IT Helpdesk and Incident Management

DeskFlow extends this repository's Node.js and Express application with an employee helpdesk and an administrator workspace. Employees raise and track their own tickets; administrators review requests, update statuses and add remarks. The application keeps the existing `/status` health endpoint and listens on `PORT` for Render.

## Architecture

- `app.js` defines the routes, CSRF checks, authentication and server-side authorization.
- `src/database.js` stores users and tickets in MongoDB; `src/start.js` starts the app and persistent MongoDB session store.
- `public/` contains the responsive HTML, CSS and JavaScript. Dashboard navigation changes modules without a page reload.
- `scripts/create-user.js` creates an account without replacing an existing one. Passwords are hashed with bcrypt.
- `test/` exercises the HTTP API using an isolated in-memory repository and session store, so the tests do not require Atlas credentials.

Tickets have a UUID-based ID, owner, creation and update times, status and administrator remarks. Sessions use an HTTP-only, SameSite cookie; the cookie is also Secure when `NODE_ENV=production`. Requests that modify data require a session-bound CSRF token. Login attempts are rate-limited. Set `NODE_ENV=production` only behind HTTPS, such as Render's proxy.

## Requirements and local setup

1. Install Node.js 22 and have a MongoDB database available, either MongoDB Atlas or a local MongoDB instance.
2. Run `npm ci`.
3. Configure the following environment variables in your shell or hosting provider's secret settings:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string including a database name, such as `deskflow`. Keep credentials private. |
| `SESSION_SECRET` | A long, random secret of at least 32 characters. Keep it stable across restarts and private. |
| `NODE_ENV` | Use `production` on Render; omit for local HTTP development. |
| `PORT` | Optional locally; Render supplies this automatically. |

4. Create one employee and one administrator account as described below.
5. Run `npm start` and open the local address displayed by your development environment (default port 3000).
6. Run `npm test` for the automated API tests. To include the MongoDB integration test, set `MONGODB_TEST_URI` to a **dedicated disposable test database** before running the tests. The test creates records and sessions in that database; it does not delete them.

The application does not load `.env` files automatically. If you use one with your own tooling, keep it untracked and never commit it. Do not expose the MongoDB URI, session secret or account passwords in logs or screenshots.

## MongoDB Atlas

Create a cluster and database user with the minimum required access to the application database. Add the connection string to `MONGODB_URI`, including the desired database name. Configure Atlas network access to permit the host that runs DeskFlow. Render's outbound addresses may require an Atlas network-access rule appropriate for your account; restrict access wherever your environment allows. The application creates indexes and the `users`, `tickets` and `sessions` collections as needed. No real Atlas connection is included in this repository.

## Create demo accounts securely

Run `npm run create-user` once for each account in a trusted environment with `MONGODB_URI` set. Supply `DESKFLOW_USERNAME`, `DESKFLOW_ROLE` (`employee` or `admin`) and `DESKFLOW_PASSWORD` as temporary environment variables. The password must be at least 12 characters and at most 72 UTF-8 bytes. Use different, unique passwords for the two accounts; never commit them. The command refuses to overwrite an existing username.

For PowerShell, use a masked prompt rather than placing a password in the command history:

```powershell
$env:DESKFLOW_USERNAME = Read-Host 'Username'
$env:DESKFLOW_ROLE = Read-Host 'Role (employee or admin)'
$deskflowSecure = Read-Host 'Password' -AsSecureString
$deskflowPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($deskflowSecure)
try {
    $env:DESKFLOW_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($deskflowPtr)
    npm run create-user
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($deskflowPtr)
    Remove-Item Env:DESKFLOW_PASSWORD -ErrorAction SilentlyContinue
}
```

Repeat for the other role. Set `MONGODB_URI` securely in the same shell beforehand. Account creation is an explicit administrative action; it is not performed automatically on every deploy.

## Demonstration

Sign in as an employee, raise a ticket and check that it appears as Submitted under Track Ticket. Log out, sign in as an administrator, choose View Tickets → Manage, set the status to Resolved, add remarks and save. Sign back in as the employee and refresh Track Ticket to see the update. An employee cannot see another employee's tickets or change a ticket's status through the API.

## CI/CD and deployment

The existing GitHub Actions workflow retains five sequential jobs: GitHub source, Node.js 22 build and tests, DeepSource analysis, Semgrep/Trivy security scanning, and Render deployment. DeepSource analysis is checked for the matching commit. The deployment job runs only for `main` after the required previous jobs succeed. Pull requests do not deploy through this job. GitHub Actions secrets remain in repository settings and are not stored in the project.

For Render, configure the existing Node web service to run `npm ci` for the build and `npm start` to start. Add `MONGODB_URI`, `SESSION_SECRET`, and `NODE_ENV=production` in Render's environment settings, and permit the service's database connection in Atlas. Create the employee and admin accounts against the same database using the secure account-creation command. Keep the existing deploy hook and read-only API key configured in GitHub Actions secrets. Confirm the Render service's own automatic-deploy setting does not bypass the workflow's checks before using this project in production.
