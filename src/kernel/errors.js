'use strict';
/** Erreur métier transportée à travers les connecteurs jusqu'à la passerelle REST. */
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status; this.code = code; this.details = details;
  }
}
const E = {
  badRequest: (m, d) => new AppError(400, 'BAD_REQUEST', m, d),
  unauthorized: (m = 'Authentification requise') => new AppError(401, 'UNAUTHORIZED', m),
  forbidden: (m = 'Action interdite') => new AppError(403, 'FORBIDDEN', m),
  notFound: (m = 'Ressource introuvable') => new AppError(404, 'NOT_FOUND', m),
  conflict: (m) => new AppError(409, 'CONFLICT', m),
  invalid: (m, d) => new AppError(422, 'VALIDATION_ERROR', m, d),
  unavailable: (m) => new AppError(503, 'UNAVAILABLE', m),
};
module.exports = { AppError, E };
