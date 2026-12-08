'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Component } = require('../kernel/Component');
const { E } = require('../kernel/errors');
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/** Stockage de fichiers (images des publications) sur disque. */
class MediaStore extends Component {
  static descriptor = {
    description: 'Stockage des images téléversées (data-URL → fichier servi sous /uploads).',
    ports: [{ name: 'api', kind: 'ProvidedPort', interface: 'IMedia', methods: ['saveImage'] }],
  };
  async onStart() { fs.mkdirSync(this.ctx.config.uploadsDir, { recursive: true }); }
  async saveImage(dataUrl) {
    const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m || !EXT[m[1]]) throw E.invalid('Image invalide (png, jpeg, webp ou gif en base64)');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 2 * 1024 * 1024) throw E.invalid('Image trop lourde (2 Mo max)');
    const name = `${crypto.randomBytes(12).toString('hex')}.${EXT[m[1]]}`;
    await fs.promises.writeFile(path.join(this.ctx.config.uploadsDir, name), buf);
    return { url: `/uploads/${name}`, size: buf.length };
  }
}
module.exports = { MediaStore };
