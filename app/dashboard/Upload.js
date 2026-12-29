'use client';
import { useState } from 'react';
import { db } from '../../lib/db';

const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });

// Phone photos are large, so shrink images before sending.
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
}

export default function Upload({ onSave }) {
  const [draft, setDraft] = useState(null);
  const [msg, setMsg] = useState('');

  async function read(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setDraft(null); setMsg('Reading your report…');
    try {
      const pdf = file.type === 'application/pdf';
      const data = await base64(pdf ? file : await shrink(file));
      const { data: { session } } = await db.auth.getSession();
      const res = await fetch('/api/extract', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ data, type: pdf ? file.type : 'image/jpeg' }) });
      const out = await res.json();
      if (!res.ok) return setMsg(out.error);
      setDraft(out); setMsg('AI-read. Compare every value with your report before saving.');
    } catch { setMsg('Could not read that file. Try a clearer photo or a smaller PDF.'); }
  }

  async function save() {
    if (await onSave({ title: draft.title, details: `${draft.details}\n(AI-read, checked by patient)` })) { setDraft(null); setMsg('Report saved.'); }
  }

  return (
    <div>
      <label>Upload a report photo or PDF<input type="file" accept="image/*,application/pdf" onChange={read} /></label>
      <p role="status">{msg}</p>
      {draft && <>
        <input aria-label="Report name" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
        <textarea aria-label="Results" rows={8} style={{ width: '100%', font: 'inherit' }} value={draft.details} onChange={e => setDraft({ ...draft, details: e.target.value })} />
        <button onClick={save}>I checked it, save</button>
        <button onClick={() => { setDraft(null); setMsg(''); }}>Discard</button>
      </>}
    </div>
  );
}
