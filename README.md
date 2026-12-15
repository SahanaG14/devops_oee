# DeskFlow – IT Helpdesk and Incident Management

DeskFlow is a Node.js and Express application for raising and managing IT support tickets. Employees can create and track only their own tickets; administrators can review all tickets, change status and add remarks. The existing `/status` health endpoint and Render `PORT` support remain available.

## How it works

The responsive interface in `public/` calls the Express API in `app.js`. Role checks and ticket ownership are enforced on the server. `src/storage.js` saves accounts and tickets in a local JSON file and stores sessions in separate files. There is **no database service**. Passwords are bcrypt-hashed; cookies are HTTP-only, SameSite and Secure in production, and changes require a CSRF token. The login endpoint is rate-limited.

This file store is intended for a **single app instance** and a small demonstration. It is not suitable for multiple instances or concurrent account-creation processes. Back up the data directory securely. The default `data/` directory is ignored by Git.

## Setup

1. Install Node.js 22 and run `npm ci`.
2. Set `SESSION_SECRET` to a random private string of at least 32 characters in your environment. Set `DATA_DIR` only if you want to use a location other than the local `data/` folder.
3. Configure initial accounts as described below.
4. Run `npm start` and open `http://localhost:3000`. The `PORT` environment variable overrides port 3000.
5. Run `npm test` to execute API and file-persistence tests.

The app does not automatically read `.env` files. Do not commit secrets, account passwords, or data files.

## Create demo accounts

The first time the app starts, it can create accounts from the following environment variables:

| Variable | Purpose |
| --- | --- |
| `SESSION_SECRET` | Random secret, at least 32 characters |
| `DATA_DIR` | Optional writable storage directory |
| `DESKFLOW_EMPLOYEE_USERNAME` | Initial employee username |
| `DESKFLOW_EMPLOYEE_PASSWORD` | Initial employee password |
| `DESKFLOW_ADMIN_USERNAME` | Initial administrator username |
| `DESKFLOW_ADMIN_PASSWORD` | Initial administrator password |
| `NODE_ENV` | Set to `production` on Render; omit for local HTTP |

Choose different usernames and strong passwords. Passwords must be at least 12 characters and at most 72 UTF-8 bytes. Existing accounts are not changed or reset when the environment variables change. Configure values in the hosting provider's environment settings, not in source code or commits.

Alternatively, stop the application and run `npm run create-user` with `DESKFLOW_USERNAME`, `DESKFLOW_ROLE` (`employee` or `admin`) and `DESKFLOW_PASSWORD` set temporarily. This command refuses to overwrite an existing username. Do not run the command concurrently with the app: the single-process file store does not coordinate writes across processes.

## Demonstration

Sign in as the employee, raise a ticket and check its Submitted status under Track Ticket. Log out and sign in as the admin; open View Tickets, select Manage, choose Resolved, add remarks and save. Sign back in as the employee and refresh Track Ticket to see the update.

## GitHub Actions and Render

The existing pipeline remains sequential: GitHub Source → Build and Test → DeepSource → Semgrep/Trivy → Render. The deployment job runs only on `main` after the preceding jobs pass. DeepSource is checked against the matching commit. Existing GitHub secrets are unchanged.

On Render, set `NODE_ENV=production`, `SESSION_SECRET`, and the four initial-account variables in the service's private environment settings. Use `npm ci` as the build command and `npm start` as the start command. **Render's ordinary filesystem is ephemeral:** without a persistent disk mounted at `DATA_DIR`, accounts, tickets and sessions can be lost on restart or redeploy. Render persistent disks may require a paid plan. For a free demonstration, accept that data may be reset, or run the app locally with a persistent directory. Use one instance only. Verify the service's own automatic-deploy setting does not bypass the GitHub Actions gates.
