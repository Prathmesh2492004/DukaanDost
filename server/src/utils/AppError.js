// Throw this anywhere in a route/service and the error handler turns it into a clean JSON reply
class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

module.exports = AppError;
