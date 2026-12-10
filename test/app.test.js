
const test = require("node:test");
const assert = require("node:assert");
const app = require("../app");

test("Application should respond successfully", async () => {
    const server = app.listen(0);

    try {
        const port = server.address().port;
        const response = await fetch(`http://localhost:${port}/`);

        assert.strictEqual(response.status, 200);

        const message = await response.text();

        assert.strictEqual(
            message,
            "Secure CI/CD Pipeline Project is Running!"
        );
    } finally {
        server.close();
    }
});

const password = "admin112";
module.exports = { username: "admin_user", password };
