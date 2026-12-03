import { useState } from 'react';
import type { User } from '../../../shared/src/types';
import { ApiError, login, register } from '../api';
import InstallApp from '../components/InstallApp';
import BanNotice from '../components/BanNotice';

export default function Auth({ onDone }: { onDone: (user: User) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Нас, хүйс — бүртгэлд сонголттой (хоосон орхиж болно). Зөвхөн
  // профайл дээр харагдана, чат/пост/жагсаалтад хэзээ ч гарахгүй.
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<'' | 'male' | 'female'>('');
  const [error, setError] = useState('');
  /** Бантай хаягаар нэвтрэх гэсэн үеийн мэдэгдэл (хугацаатай). */
  const [ban, setBan] = useState<{ bannedUntil: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError('');
    setBan(null);
    setBusy(true);
    try {
      const user =
        mode === 'register'
          ? await register(name, username, password, {
              age: age.trim() === '' ? null : Number(age),
              gender: gender === '' ? null : gender,
            })
          : await login(username, password);
      onDone(user);
    } catch (err) {
      if (err instanceof ApiError && err.banned) {
        // Бандуулсан — хугацааг нь тод харуулна.
        setBan({ bannedUntil: err.bannedUntil ?? null });
      } else {
        setError(err instanceof ApiError ? err.message : 'Алдаа гарлаа. Дахин оролдоно уу.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-logo">💬</div>
        <h1>Чат</h1>
        <p className="auth-sub">
          Пост оруулж, нийтийн чатанд чатлаарай.
          <br />
          Хамгийн түрүүнд бүртгүүлсэн хүн 👑 том админ болно.
        </p>
        <div className="auth-tabs">
          <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>
            Бүртгүүлэх
          </button>
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>
            Нэвтрэх
          </button>
        </div>
        <form onSubmit={submit} className="auth-form">
          {mode === 'register' && (
            <label>
              Нэр
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Таны нэр" autoComplete="name" />
            </label>
          )}
          <label>
            Нэвтрэх нэр
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="жишээ: tsoogii" autoComplete="username" />
          </label>
          <label>
            Нууц үг
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Хамгийн багадаа 4 тэмдэгт" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
          </label>
          {mode === 'register' && (
            <>
              <label>
                Нас <span className="muted small">(сонголттой)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="жишээ: 35"
                  autoComplete="off"
                />
              </label>
              <label>
                Хүйс <span className="muted small">(сонголттой)</span>
                <select value={gender} onChange={(e) => setGender(e.target.value as '' | 'male' | 'female')}>
                  <option value="">Сонгохгүй</option>
                  <option value="male">Эрэгтэй</option>
                  <option value="female">Эмэгтэй</option>
                </select>
              </label>
              <p className="muted small">
                Нас, хүйс нь зөвхөн таны профайл дээр харагдана — чат, пост, гишүүдийн
                жагсаалтад хэзээ ч гарахгүй. Дараа нь профайл дээрээ өөрчилж болно.
              </p>
            </>
          )}
          {ban ? (
            <BanNotice bannedUntil={ban.bannedUntil} />
          ) : (
            error && <p className="error">{error}</p>
          )}
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Түр хүлээнэ үү…' : mode === 'register' ? 'Бүртгүүлэх' : 'Нэвтрэх'}
          </button>
        </form>
        <InstallApp />
      </div>
    </div>
  );
}
