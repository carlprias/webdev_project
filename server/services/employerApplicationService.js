const { query, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { logActivity } = require('./activityService');

const shape = (r) => ({
  id: r.id, userId: r.user_id, organizationName: r.organization_name, contactPerson: r.contact_person,
  businessEmail: r.business_email, businessPhone: r.business_phone, organizationAddress: r.organization_address,
  industry: r.industry, organizationDescription: r.organization_description, website: r.website,
  hasLogo: !!r.organization_logo,
  status: r.status, reviewNote: r.review_note, createdAt: r.created_at,
  applicant: r.first_name ? { firstName: r.first_name, lastName: r.last_name, email: r.email } : undefined,
});

async function getMine(userId) {
  const { rows } = await query('SELECT * FROM employer_applications WHERE user_id = $1', [userId]);
  return rows[0] ? shape(rows[0]) : null;
}

async function submit(userId, data, logo, ip) {
  const prior = await getMine(userId);
  if (prior?.status === 'approved') throw new HttpError(409, 'Your employer access is already approved.', 'EMPLOYER_ALREADY_APPROVED');
  if (prior?.status === 'pending') throw new HttpError(409, 'Your employer application is already awaiting review.', 'EMPLOYER_APPLICATION_PENDING');
  const { rows } = await query(
    `INSERT INTO employer_applications
      (user_id, organization_name, contact_person, business_email, business_phone, organization_address, industry, organization_description, website, organization_logo, status, review_note, reviewed_by, reviewed_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending',NULL,NULL,NULL)
     ON CONFLICT (user_id) DO UPDATE SET organization_name=EXCLUDED.organization_name, contact_person=EXCLUDED.contact_person,
       business_email=EXCLUDED.business_email, business_phone=EXCLUDED.business_phone, organization_address=EXCLUDED.organization_address,
       industry=EXCLUDED.industry, organization_description=EXCLUDED.organization_description, website=EXCLUDED.website,
       organization_logo=COALESCE(EXCLUDED.organization_logo, employer_applications.organization_logo),
       status='pending', review_note=NULL, reviewed_by=NULL, reviewed_at=NULL
     RETURNING *`,
    [userId, data.organizationName, data.contactPerson, data.businessEmail, data.businessPhone, data.organizationAddress, data.industry, data.organizationDescription, data.website, logo?.relativePath || null]
  );
  await logActivity({ userId, action: 'EMPLOYER_APPLICATION_SUBMITTED', description: `Employer access requested for ${data.organizationName}.`, ip });
  return shape(rows[0]);
}

async function list(status = 'pending') {
  if (!['pending', 'approved', 'rejected', 'all'].includes(status)) throw new HttpError(400, 'Invalid application status.', 'VALIDATION_ERROR');
  const values = status === 'all' ? [] : [status];
  const where = status === 'all' ? '' : 'WHERE ea.status = $1';
  const { rows } = await query(
    `SELECT ea.*, u.first_name, u.last_name, u.email FROM employer_applications ea JOIN users u ON u.id=ea.user_id ${where} ORDER BY ea.created_at DESC, ea.id DESC`, values
  );
  return { applications: rows.map(shape) };
}

async function review(actor, id, decision, note, ip) {
  if (!['approved', 'rejected'].includes(decision)) throw new HttpError(400, 'Choose approve or reject.', 'VALIDATION_ERROR');
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM employer_applications WHERE id=$1 FOR UPDATE', [id]);
    const app = rows[0];
    if (!app || app.status !== 'pending') throw new HttpError(404, 'Pending employer application not found.', 'NOT_FOUND');
    if (decision === 'approved') {
      await client.query(
        `INSERT INTO employer_profiles (user_id, organization_name, organization_description, organization_address, contact_person, organization_logo, business_email, business_phone, industry, website)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (user_id) DO UPDATE SET organization_name=EXCLUDED.organization_name,
          organization_description=EXCLUDED.organization_description, organization_address=EXCLUDED.organization_address,
          contact_person=EXCLUDED.contact_person, organization_logo=COALESCE(EXCLUDED.organization_logo, employer_profiles.organization_logo),
          business_email=EXCLUDED.business_email, business_phone=EXCLUDED.business_phone, industry=EXCLUDED.industry, website=EXCLUDED.website`,
        [app.user_id, app.organization_name, app.organization_description, app.organization_address, app.contact_person, app.organization_logo, app.business_email, app.business_phone, app.industry, app.website]
      );
      await client.query("UPDATE users SET role='employer' WHERE id=$1", [app.user_id]);
    }
    const { rows: updated } = await client.query(
      `UPDATE employer_applications SET status=$2, review_note=$3, reviewed_by=$4, reviewed_at=NOW() WHERE id=$1 RETURNING *`,
      [id, decision, note || null, actor.id]
    );
    await logActivity({ userId: actor.id, action: `EMPLOYER_APPLICATION_${decision.toUpperCase()}`, description: `${decision} employer application ${id}.`, ip }, client);
    return shape(updated[0]);
  });
}

module.exports = { getMine, submit, list, review };
