const AppError = require("../utils/AppError");

function notFound(req, _res, next) {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  if (err.name === "SequelizeUniqueConstraintError") {
    const field = err.errors?.[0]?.path || "value";
    return res.status(409).json({ error: `That ${field} is already in use.` });
  }
  if (err.name === "SequelizeValidationError") {
    return res.status(400).json({ error: err.errors.map((e) => e.message).join(", ") });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON in request body." });
  }

  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "Something went wrong on our side." : err.message });
}

module.exports = { notFound, errorHandler };
