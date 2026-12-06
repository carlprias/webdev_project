/* Phase 10: a student's reusable document library (certificates, endorsement letters, transcripts, ...). */
const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const files = require('./fileService');
const { logActivity } = require('./activityService');
const { cleanText, assertValid } = require('../validators/common');

const MAX_DOCUMENTS = 20;
const shape = (r) => ({ id: r.id, label: r.label, name: r.original_name, size: r.size_bytes, createdAt: r.created_at });
const parseId = (id) => {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  return String(id);
};

async function list(studentId) {
  const { rows } = await query('SELECT * FROM student_documents WHERE student_id = $1 ORDER BY created_at DESC, id DESC', [studentId]);
  return { documents: rows.map(shape), limit: MAX_DOCUMENTS };
}

async function add(studentId, stored, body, ip) {
  try {
    const label = cleanText(body?.label);
    const errors = {};
    if (label.length < 2) errors.label = 'Describe the document, for example "Transcript of records".';
    else if (label.length > 100) errors.label = 'The description must be 100 characters or fewer.';
    assertValid(errors);
    const count = Number((await query('SELECT COUNT(*) FROM student_documents WHERE student_id = $1', [studentId])).rows[0].count);
    if (count >= MAX_DOCUMENTS) throw new HttpError(409, `Your library can hold up to ${MAX_DOCUMENTS} documents. Delete one to add another.`, 'LIBRARY_FULL');
    const { rows } = await query(
      'INSERT INTO student_documents (student_id, label, original_name, document_path, size_bytes) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [studentId, label, stored.originalName.slice(0, 255), stored.relativePath, stored.size]
    );
    await logActivity({ userId: studentId, action: 'LIBRARY_DOCUMENT_ADDED', description: `Added "${label}" to the document library.`, ip });
    return shape(rows[0]);
  } catch (err) {
    await files.deleteStored(stored.relativePath); // nothing was saved, so the uploaded file must not stay on disk
    throw err;
  }
}

async function getOwned(studentId, rawId) {
  const { rows } = await query('SELECT * FROM student_documents WHERE id = $1 AND student_id = $2', [parseId(rawId), studentId]);
  if (!rows[0]) throw new HttpError(404, 'Document not found.', 'NOT_FOUND');
  return rows[0];
}

async function remove(studentId, rawId, ip) {
  const doc = await getOwned(studentId, rawId);
  await query('DELETE FROM student_documents WHERE id = $1', [doc.id]);
  await files.deleteStored(doc.document_path); // applications keep their own copies, so nothing submitted is affected
  await logActivity({ userId: studentId, action: 'LIBRARY_DOCUMENT_DELETED', description: `Removed "${doc.label}" from the document library.`, ip });
}

module.exports = { list, add, getOwned, remove, MAX_DOCUMENTS };
