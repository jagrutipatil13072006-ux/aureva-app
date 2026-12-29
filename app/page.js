'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { db } from '../lib/db';

export default function Login() {
  const router = useRouter();
  const [msg, setMsg] = useState('');
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const creds = { email: f.get('email'), password: f.get('password') };
    const signup = e.nativeEvent.submitter.value === 'signup';
    const { data, error } = signup
      ? await db.auth.signUp({ ...creds, options: { data: { full_name: f.get('name') } } })
      : await db.auth.signInWithPassword(creds);
    if (error) return setMsg(error.message);
    if (!data.session) return setMsg('Check your email to confirm, then log in.');
    router.push('/dashboard');
  }
  return (
    <form onSubmit={submit}>
      <h2>Log in or create a patient account</h2>
      <input name="name" placeholder="Full name (new accounts only)" />
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password" minLength={6} required />
      <button value="login">Log in</button>
      <button value="signup">Create account</button>
      <p role="status">{msg}</p>
    </form>
  );
}
