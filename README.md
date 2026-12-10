# devops_oee

A Node.js application with a GitHub Actions CI/CD pipeline.

## Local development

Run `npm ci` to install dependencies and `npm test` to run the tests.

## CI/CD

Pushes to `main` run the source, build, DeepSource, security, and deployment jobs in sequence. DeepSource analyses new default-branch commits; its results appear under History → Baseline. The deployment job runs only after the required checks pass.
