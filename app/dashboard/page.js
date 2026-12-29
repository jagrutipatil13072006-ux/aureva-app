'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { db } from '../../lib/db';
import Upload from './Upload';

export default function Dashboard() {
  const router = useRouter();
  const [s, set] = useState(null);
  const [msg, setMsg] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('Home');

  async function load() {
    const { data: { user } } = await db.auth.getUser();
    if (!user) return router.replace('/');
    const all = await Promise.all([
      db.from('profiles').select('*').eq('id', user.id).single(),
      db.from('profiles').select('id,full_name').eq('role', 'doctor'),
      db.from('appointments').select('*,patient:profiles!patient_id(full_name),doctor:profiles!doctor_id(full_name)').order('starts_at'),
      db.from('prescriptions').select('*').order('approved_at', { ascending: false }),
      db.from('medical_records').select('*').order('created_at', { ascending: false }),
      db.from('consents').select('*').is('revoked_at', null).gt('expires_at', new Date().toISOString()),
    ]);
    const bad = all.find(r => r.error);
    if (bad) return setMsg(bad.error.message);
    const [me, doctors, appts, rx, records, consents] = all.map(r => r.data);
    set({ me, doctors, appts, rx, records, consents });
  }
  useEffect(() => { load(); }, []);

  async function run(query) {
    const { error } = await query;
    setMsg(error ? error.message : 'Saved.');
    await load();
    return !error;
  }
  const status = (id, value) => run(db.from('appointments').update({ status: value }).eq('id', id));
  const submit = fn => e => { e.preventDefault(); const form = e.currentTarget; fn(Object.fromEntries(new FormData(form)), form); };

  async function ask(question, patientId) {
    setTab('AI'); setBusy(true); setAnswer('Writing…');
    try {
      const { data: { session } } = await db.auth.getSession();
      const res = await fetch('/api/ai', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ question, patientId }) });
      setAnswer((await res.json()).text);
    } catch { setAnswer('Could not reach the AI. Try again.'); }
    setBusy(false);
  }

  if (!s) return <p>{msg || 'Loading…'}</p>;
  const doctor = s.me.role === 'doctor';
  const name = id => s.appts.find(a => a.patient_id === id)?.patient?.full_name || 'Patient';
  const count = st => s.appts.filter(a => a.status === st).length;
  const next = s.appts.find(a => a.status === 'waiting');
  const cards = doctor
    ? [['Waiting', count('waiting'), 'Visits'], ['In consultation', count('in_consultation'), 'Visits'], ['Completed', count('completed'), 'Visits'], ['Shared reports', s.records.length, 'Reports']]
    : [['Next visit', next ? new Date(next.starts_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'None', 'Visits'], ['Reports', s.records.length, 'Reports'], ['Active shares', s.consents.length, 'Reports'], ['Prescriptions', s.rx.length, 'Medicines']];
  return (<>
    <p>Signed in as {s.me.full_name || 'unnamed user'} ({s.me.role}). <button onClick={async () => { await db.auth.signOut(); router.replace('/'); }}>Log out</button> <button onClick={() => { setAnswer(''); load(); }}>Refresh</button></p>
    <p role="status">{msg}</p>

    <nav style={{ gridColumn: '1/-1' }}>
      {['Home', 'Visits', 'Reports', 'AI', 'Medicines'].map(t => <button key={t} aria-pressed={tab === t} style={tab === t ? { background: '#C7A77A', color: '#171B24' } : undefined} onClick={() => setTab(t)}>{t}</button>)}
    </nav>

    {tab === 'Home' && <div style={{ gridColumn: '1/-1', display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
      {cards.map(([label, value, to]) => <section key={label} onClick={() => setTab(to)} style={{ cursor: 'pointer' }}><h2 style={{ fontSize: '2rem' }}>{value}</h2>{label}</section>)}
    </div>}

    {tab === 'Visits' && !doctor && (
      <form onSubmit={submit(f => run(db.from('appointments').insert({ patient_id: s.me.id, doctor_id: f.doctor, starts_at: new Date(f.time).toISOString() })))}>
        <h2>Book a visit</h2>
        <select name="doctor" required>{s.doctors.map(d => <option key={d.id} value={d.id}>{d.full_name}</option>)}</select>
        <input name="time" type="datetime-local" required />
        <button>Book visit</button>
      </form>
    )}

    {tab === 'Visits' && <section>
      <h2>{doctor ? 'Patient queue' : 'Your visits'}</h2>
      {!s.appts.length && <p>No visits yet.</p>}
      {s.appts.map(a => (
        <div key={a.id}>
          <p>{(doctor ? a.patient : a.doctor)?.full_name}, {new Date(a.starts_at).toLocaleString('en-IN')}: {a.status.replace('_', ' ')}</p>
          {!doctor && a.status === 'waiting' && <button onClick={() => status(a.id, 'cancelled')}>Cancel visit</button>}
          {doctor && a.status === 'waiting' && <button onClick={() => status(a.id, 'in_consultation')}>Start consultation</button>}
          {doctor && <button disabled={busy} onClick={() => ask('Summarise this patient for my consultation.', a.patient_id)}>AI summary</button>}
          {doctor && a.status === 'in_consultation' && (
            <form onSubmit={submit(async f => {
              const items = [{ medicine: f.medicine, frequency: f.frequency, days: Number(f.days) }];
              if (await run(db.from('prescriptions').insert({ patient_id: a.patient_id, items, approved_at: new Date().toISOString() }))) await status(a.id, 'completed');
            })}>
              <input name="medicine" placeholder="Medicine and dose" required />
              <input name="frequency" placeholder="Frequency" required />
              <input name="days" type="number" min="1" placeholder="Duration in days" required />
              <button>Approve and send</button>
            </form>
          )}
        </div>
      ))}
    </section>}

    {tab === 'Reports' && <section>
      <h2>{doctor ? 'Shared reports' : 'Your reports'}</h2>
      {!s.records.length && <p>{doctor ? 'No patient has shared a report.' : 'No reports yet.'}</p>}
      {s.records.map(r => (
        <div key={r.id}>
          <p><b>{r.title}</b>{doctor && `, ${name(r.patient_id)}`}<br /><span style={{ whiteSpace: 'pre-wrap' }}>{r.details}</span></p>
          {!doctor && s.doctors.map(d => s.consents.some(c => c.record_id === r.id && c.doctor_id === d.id)
            ? <button key={d.id} onClick={() => run(db.from('consents').update({ revoked_at: new Date().toISOString() }).eq('record_id', r.id).eq('doctor_id', d.id).is('revoked_at', null))}>Stop sharing with {d.full_name}</button>
            : <button key={d.id} onClick={() => run(db.from('consents').insert({ record_id: r.id, doctor_id: d.id, expires_at: new Date(Date.now() + 864e5).toISOString() }))}>Share with {d.full_name} for 1 day</button>)}
        </div>
      ))}
      {!doctor && <Upload onSave={r => run(db.from('medical_records').insert({ category: 'report', ...r }))} />}
      {!doctor && (
        <form onSubmit={submit(async (f, form) => { if (await run(db.from('medical_records').insert({ category: 'report', title: f.title, details: f.details }))) form.reset(); })}>
          <input name="title" placeholder="Report name, for example Blood test" required />
          <input name="details" placeholder="Results as written on the report" required />
          <button>Add report</button>
        </form>
      )}
    </section>}

    {tab === 'AI' && <section>
      <h2>AUREVA AI</h2>
      {!doctor && <form onSubmit={submit(f => ask(f.q))}>
        <input name="q" placeholder="Explain my report in Hindi" required />
        <button disabled={busy}>Ask</button>
      </form>}
      <p style={{ whiteSpace: 'pre-wrap' }} role="status">{answer || (doctor ? 'Press AI summary on a patient.' : '')}</p>
      <small>AI can be wrong. It does not replace a doctor.</small>
    </section>}

    {tab === 'Medicines' && <section>
      <h2>Prescriptions</h2>
      {!s.rx.length && <p>None yet.</p>}
      {s.rx.map(p => p.items.map((i, n) => <p key={p.id + n}>{doctor && `${name(p.patient_id)}: `}{i.medicine}, {i.frequency}, {i.days} days</p>))}
    </section>}
  </>);
}
