const { Notification } = require("../models");

/**
 * Raise an in-app alert. `key` makes it idempotent: the same key is only ever
 * stored once, so jobs can run as often as they like without spamming.
 */
async function notify({ type, title, message = null, link = null, severity = "info", key = null }, transaction) {
  if (key && (await Notification.findOne({ where: { dedupeKey: key }, transaction }))) return null;
  try {
    return await Notification.create({ type, title, message, link, severity, dedupeKey: key }, { transaction });
  } catch (err) {
    if (err.name === "SequelizeUniqueConstraintError") return null; // raced with another run
    throw err;
  }
}

module.exports = { notify };
