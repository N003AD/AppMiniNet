'use strict';
const path = require('path');
const root = path.resolve(__dirname, '..');
module.exports = {
  root,
  port: Number(process.env.PORT) || 3000,
  dbFile: process.env.DB_FILE || path.join(root, 'data', 'mininet.db'),
  uploadsDir: process.env.UPLOADS_DIR || path.join(root, 'data', 'uploads'),
  auditFile: process.env.AUDIT_FILE || path.join(root, 'data', 'audit.log'),
  jwtSecret: process.env.JWT_SECRET || 'mininet-dev-secret-change-me',
  acmeFile: path.join(root, 'architecture', 'mininet.acme'),
  openapiFile: path.join(root, 'openapi', 'openapi.yaml'),
};
