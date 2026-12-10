// CI demo: application tests
const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;

// Home route
app.get("/", (req, res) => {
    res.send("Secure CI/CD Pipeline Project is Running!");
});

app.get("/", (req, res) => {
    res.send("test 1");
});

// Application status route
app.get("/status", (req, res) => {
    res.status(200).json({
        status: "Operational",
        message: "Application is running successfully"
    });
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = app;
