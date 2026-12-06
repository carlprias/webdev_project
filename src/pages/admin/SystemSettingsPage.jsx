import { useEffect, useState } from 'react';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import { PageLoader } from '../../components/common/Spinner';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';

const SWITCHES = [
  { key: 'registrationEnabled', label: 'Allow new student registration', help: 'When off, the registration page tells visitors that sign-ups are closed. Existing users can still sign in.' },
  { key: 'deadlineRemindersEnabled', label: 'Send deadline reminders', help: 'Emails and notifies students whose profile matches an opening that closes within 3 days, if they have not applied.' },
];
const lastRun = (r) => (r?.at ? `${new Date(r.at).toLocaleString()} (${r.count} affected)` : 'Not run since the server started');

export default function SystemSettingsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState({ type: 'success', text: '' });
  const [saving, setSaving] = useState('');
  const [running, setRunning] = useState('');

  const load = () => adminService.getSettings().then(setData).catch((e) => setError(parseApiError(e).message));
  useEffect(() => { load(); }, []);
  if (error) return <Alert type="error">{error}</Alert>;
  if (!data) return <PageLoader />;
  const { settings, runtime, lastRuns } = data;

  const toggle = async (key) => {
    setSaving(key); setNotice({ type: 'success', text: '' });
    try {
      const res = await adminService.updateSettings({ [key]: !settings[key] });
      setData(res);
      setNotice({ type: 'success', text: 'Setting saved.' });
    } catch (err) { setNotice({ type: 'error', text: parseApiError(err).message }); } finally { setSaving(''); }
  };

  const run = async (kind) => {
    setRunning(kind); setNotice({ type: 'success', text: '' });
    try {
      if (kind === 'close') { const r = await adminService.closeExpired(); setNotice({ type: 'success', text: `${r.closed} expired posting${r.closed === 1 ? ' was' : 's were'} closed.` }); }
      else { const r = await adminService.sendReminders(); setNotice({ type: 'success', text: `${r.sent} reminder${r.sent === 1 ? ' was' : 's were'} sent.` }); }
      await load();
    } catch (err) { setNotice({ type: 'error', text: parseApiError(err).message }); } finally { setRunning(''); }
  };

  const rows = [
    ['Environment', runtime.environment], ['Email delivery', runtime.emailConfigured ? 'Configured (SMTP)' : 'Not configured (emails are printed to the server console)'],
    ['Sign-in code validity', `${runtime.otpExpiryMinutes} minutes`], ['Sign-in code attempts', runtime.otpMaxAttempts], ['Resend cooldown', `${runtime.otpResendCooldownSeconds} seconds`],
    ['Login lockout', `after ${runtime.maxFailedLogins} wrong passwords, for ${runtime.lockoutMinutes} minutes`], ['Session token lifetime', `${runtime.accessTokenMinutes} minutes (renewed automatically)`],
    ['Automatic closing runs', runtime.autoCloseIntervalMinutes ? `every ${runtime.autoCloseIntervalMinutes} minutes` : 'Off'], ['Reminder job runs', runtime.reminderIntervalMinutes ? `every ${runtime.reminderIntervalMinutes} minutes` : 'Off'],
    ['Upload limits', `resume ${runtime.uploadLimits.resumeMB} MB, application files ${runtime.uploadLimits.applicationFileMB} MB, images ${runtime.uploadLimits.imageMB} MB`],
  ];

  return (
    <>
      <div className="page-head"><h1>System settings</h1><p>Switches that change how the portal behaves, and how it is currently configured.</p></div>
      <Alert type={notice.type}>{notice.text}</Alert>

      <section className="card section-card" aria-labelledby="sw-h">
        <h2 id="sw-h">Switches</h2>
        <ul className="switch-list">
          {SWITCHES.map((s) => (
            <li key={s.key}>
              <label className="switch">
                <input type="checkbox" role="switch" checked={settings[s.key]} disabled={saving === s.key} onChange={() => toggle(s.key)} />
                <span><strong>{s.label}</strong><span className="muted">{s.help}</span></span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="card section-card" aria-labelledby="mt-h">
        <h2 id="mt-h">Maintenance</h2>
        <p className="muted">These jobs run automatically on a schedule. You can also run them now.</p>
        <dl className="detail-grid">
          <div>
            <dt>Close expired postings</dt>
            <dd><Button variant="secondary" small loading={running === 'close'} onClick={() => run('close')}>Close expired postings now</Button><span className="cell-sub">Last run: {lastRun(lastRuns.autoClose)}</span></dd>
          </div>
          <div>
            <dt>Send deadline reminders</dt>
            <dd><Button variant="secondary" small loading={running === 'remind'} disabled={!settings.deadlineRemindersEnabled} onClick={() => run('remind')}>Send reminders now</Button><span className="cell-sub">Last run: {lastRun(lastRuns.reminders)}</span></dd>
          </div>
        </dl>
      </section>

      <section className="card section-card" aria-labelledby="cfg-h">
        <h2 id="cfg-h">Current configuration</h2>
        <p className="muted">Read only. These values come from the server's environment file; secrets and passwords are never shown here.</p>
        <dl className="config-list">
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </section>
    </>
  );
}
