const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validatePosting } = require('../validators/jobValidators');

const validate = (body) => validatePosting(
  { title: 'Posting', opportunityType: 'job', ...body },
  { complete: false, today: '2026-12-13' }
);

test('compensation bounds are optional and stored as a formatted PHP range', () => {
  assert.equal(validate({}).salaryOrAllowance, null);
  assert.equal(validate({ salaryFrom: 5000, salaryTo: '12000' }).salaryOrAllowance, 'PHP 5,000 - PHP 12,000');
});

test('compensation requires two non-negative whole-number bounds in ascending order', () => {
  for (const [body, field] of [
    [{ salaryFrom: 5000 }, 'salaryTo'],
    [{ salaryTo: 5000 }, 'salaryFrom'],
    [{ salaryFrom: 10000, salaryTo: 5000 }, 'salaryTo'],
    [{ salaryFrom: -1, salaryTo: 5000 }, 'salaryFrom'],
    [{ salaryFrom: 'negotiable', salaryTo: 5000 }, 'salaryFrom'],
    [{ salaryOrAllowance: 'Negotiable' }, 'salaryOrAllowance'],
  ]) {
    assert.throws(() => validate(body), (error) => {
      assert.equal(error.status, 400);
      assert.ok(error.details[field], `${field}: ${JSON.stringify(error.details)}`);
      return true;
    });
  }
});
