const cron = require("node-cron");
const { tick } = require("./automation");

function startScheduler() {
  // check every 10 minutes; jobs decide themselves whether they're due today
  cron.schedule("*/10 * * * *", () => tick("schedule").catch((e) => console.error("[automation]", e)));
  // and once shortly after the server starts, to catch up on anything missed while the PC was off
  setTimeout(() => tick("startup").catch((e) => console.error("[automation]", e)), 5000);
  console.log("Automation scheduler started (checks every 10 minutes)");
}

module.exports = { startScheduler };
