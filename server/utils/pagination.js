const parsePagination = (q = {}, { defaultLimit = 10, maxLimit = 50 } = {}) => {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(q.limit, 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
};

/** Escapes LIKE wildcards so user input is matched literally. */
const likePattern = (term) => `%${String(term).replace(/[\\%_]/g, '\\$&')}%`;

const pageMeta = ({ page, limit }, total) => ({ page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });

module.exports = { parsePagination, likePattern, pageMeta };
