import api from './api';

const data = (p) => p.then((r) => r.data);

/** Downloads a CSV through the API (so an expired session is refreshed) and hands it to the browser as a file. */
export async function downloadCsv(url, params, fallbackName) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const name = /filename="?([^";]+)"?/.exec(res.headers?.['content-disposition'] || '')?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  return name;
}

export const analyticsService = {
  employer: (days) => data(api.get('/employer/analytics', { params: { days } })),
  admin: (days) => data(api.get('/admin/analytics', { params: { days } })),
  exportApplicants: (params) => downloadCsv('/employer/reports/applicants.csv', params, 'applicants.csv'),
  exportReport: (type, params) => downloadCsv(`/admin/reports/${type}.csv`, params, `${type}.csv`),
};
