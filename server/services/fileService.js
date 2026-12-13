const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config/env');
const HttpError = require('../utils/httpError');

const MB = 1024 * 1024;
const KINDS = {
  resume: { dir: 'resumes', maxBytes: 5 * MB, exts: ['.pdf', '.doc', '.docx'], label: 'PDF, DOC or DOCX' },
  photo: { dir: 'photos', maxBytes: 2 * MB, exts: ['.jpg', '.jpeg', '.png', '.webp'], label: 'JPG, PNG or WebP' },
  logo: { dir: 'logos', maxBytes: 2 * MB, exts: ['.jpg', '.jpeg', '.png', '.webp'], label: 'JPG, PNG or WebP' },
  // A student's reusable document library follows the same rules as application documents.
  library: { dir: 'documents', maxBytes: 5 * MB, exts: ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'], label: 'PDF, DOC, DOCX, JPG or PNG' },
  application: { dir: 'applications', maxBytes: 5 * MB, exts: ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'], label: 'PDF, DOC, DOCX, JPG or PNG' },
};

const ROOT = config.uploadDir;
Object.values(KINDS).forEach((k) => fs.mkdirSync(path.join(ROOT, k.dir), { recursive: true }));

// File contents must match the declared extension, so renaming an .exe to .pdf is rejected.
const SIGNATURES = {
  '.pdf': (b) => b.subarray(0, 4).toString('latin1') === '%PDF',
  '.docx': (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04,
  '.doc': (b) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0,
  '.jpg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.png': (b) => b[0] === 0x89 && b.subarray(1, 4).toString('latin1') === 'PNG',
  '.webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};

const MIME = {
  '.pdf': 'application/pdf', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

async function hasValidSignature(file, ext) {
  const handle = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(16);
    await handle.read(buf, 0, 16, 0);
    return SIGNATURES[ext](buf);
  } finally {
    await handle.close();
  }
}

/** Express middleware: accepts one multipart field named "file" for the given kind and validates it. */
function uploadSingle(kind, optional = false) {
  const spec = KINDS[kind];
  const upload = multer({
    storage: multer.diskStorage({
      destination: path.join(ROOT, spec.dir),
      filename: (req, file, cb) => cb(null, `${crypto.randomBytes(16).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: spec.maxBytes, files: 1 },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!spec.exts.includes(ext)) return cb(new HttpError(400, `Unsupported file type. Upload a ${spec.label} file.`, 'FILE_TYPE'));
      return cb(null, true);
    },
  }).single('file');

  return (req, res, next) => {
    upload(req, res, async (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(400, `File is too large. The limit is ${spec.maxBytes / MB} MB.`, 'FILE_TOO_LARGE'));
        if (err instanceof multer.MulterError) return next(new HttpError(400, 'Upload failed. Send a single file in the "file" field.', 'UPLOAD_ERROR'));
        return next(err);
      }
      if (!req.file) return optional ? next() : next(new HttpError(400, 'Choose a file to upload.', 'NO_FILE'));
      const ext = path.extname(req.file.filename).toLowerCase();
      try {
        if (!(await hasValidSignature(req.file.path, ext))) {
          await fsp.unlink(req.file.path).catch(() => {});
          return next(new HttpError(400, `That file is not a valid ${spec.label} file.`, 'FILE_CONTENT'));
        }
      } catch (e) {
        return next(e);
      }
      req.storedFile = { relativePath: `${spec.dir}/${req.file.filename}`, originalName: req.file.originalname, size: req.file.size };
      return next();
    });
  };
}

/**
 * Express middleware for a multipart form with several named file fields, e.g. { resume: 1, documents: 8 }.
 * Every file is checked for type, size and real content. If anything is wrong, all files from the request are deleted.
 * On success req.storedFiles = { resume: [{ relativePath, originalName, size }], documents: [...] }.
 */
function uploadFields(kind, limits) {
  const spec = KINDS[kind];
  const upload = multer({
    storage: multer.diskStorage({
      destination: path.join(ROOT, spec.dir),
      filename: (req, file, cb) => cb(null, `${crypto.randomBytes(16).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: spec.maxBytes, files: Object.values(limits).reduce((a, b) => a + b, 0), fields: 40, fieldSize: 20 * 1024 },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!spec.exts.includes(ext)) return cb(new HttpError(400, `Unsupported file type (${file.originalname}). Upload ${spec.label} files.`, 'FILE_TYPE'));
      return cb(null, true);
    },
  }).fields(Object.entries(limits).map(([name, maxCount]) => ({ name, maxCount })));

  const removeAll = async (files) => { await Promise.all(Object.values(files || {}).flat().map((f) => fsp.unlink(f.path).catch(() => {}))); };

  return (req, res, next) => {
    upload(req, res, async (err) => {
      if (err) {
        await removeAll(req.files);
        if (err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(400, `A file is too large. The limit is ${spec.maxBytes / MB} MB per file.`, 'FILE_TOO_LARGE'));
        if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') return next(new HttpError(400, 'Too many files were attached.', 'TOO_MANY_FILES'));
        if (err instanceof multer.MulterError) return next(new HttpError(400, 'Upload failed. Check the attached files.', 'UPLOAD_ERROR'));
        return next(err);
      }
      try {
        const stored = {};
        for (const [name, list] of Object.entries(req.files || {})) {
          stored[name] = [];
          for (const f of list) {
            if (!(await hasValidSignature(f.path, path.extname(f.filename).toLowerCase()))) {
              await removeAll(req.files);
              return next(new HttpError(400, `"${f.originalname}" is not a valid ${spec.label} file.`, 'FILE_CONTENT'));
            }
            stored[name].push({ relativePath: `${spec.dir}/${f.filename}`, originalName: f.originalname, size: f.size });
          }
        }
        req.storedFiles = stored;
        return next();
      } catch (e) {
        await removeAll(req.files);
        return next(e);
      }
    });
  };
}

/** Copies a stored file to a new randomly named file in another kind's folder; returns its relative path. */
async function copyStored(relativePath, kind) {
  const src = resolveStored(relativePath);
  const name = `${crypto.randomBytes(16).toString('hex')}${path.extname(src).toLowerCase()}`;
  const rel = `${KINDS[kind].dir}/${name}`;
  await fsp.copyFile(src, resolveStored(rel));
  return rel;
}

const resolveStored = (relativePath) => {
  const abs = path.resolve(ROOT, relativePath);
  if (!abs.startsWith(ROOT + path.sep)) throw new HttpError(400, 'Invalid file path.', 'BAD_PATH');
  return abs;
};

const deleteStored = async (relativePath) => {
  if (!relativePath) return;
  try {
    await fsp.unlink(resolveStored(relativePath));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
};

/** Streams a stored file with headers that stop the browser from sniffing or caching it. */
function sendStored(res, relativePath, { downloadName = null, inline = false } = {}) {
  const abs = resolveStored(relativePath);
  if (!fs.existsSync(abs)) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  const ext = path.extname(abs).toLowerCase();
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  if (downloadName) res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${downloadName.replace(/[^\w.\- ]/g, '_')}${ext}"`);
  return res.sendFile(abs);
}

module.exports = { uploadSingle, uploadFields, copyStored, deleteStored, sendStored };
