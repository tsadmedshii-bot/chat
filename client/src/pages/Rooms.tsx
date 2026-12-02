// Нийтийн чат — одоо зөвхөн нэг нийтийн өрөө л байна. Дэлгэц дүүрэн,
// хариулах, өөрийн мессеж засах, эможи урвал боломжтой.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, TypingUser, User } from '../../../shared/src/types';
import { SYSTEM_NAME } from '../../../shared/src/types';
import { ApiError, deleteMessage, editMessage, getRoomTyping, listMessages, sendMessage, toggleReaction, typingClear, typingPing } from '../api';
import EmojiPicker from '../components/EmojiPicker';
import { EditedMark, ReactionBar, ReplyQuoteView, authorFontClass } from '../components/MessageParts';
import UserName, { Avatar } from '../components/UserBadge';

export default function Rooms({ user, onViewProfile }: { user: User; onViewProfile: (userId: number) => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [error, setError] = useState('');
  // Яг одоо бичиж буй хүмүүс (өөрийгөө хасахгүй — сервер өөрөө хасна).
  const [typing, setTyping] = useState<TypingUser[]>([]);
  // Typing ping-ийн throttle — 2 секунд тутамд нэг удаа.
  const lastPingRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const firstLoadRef = useRef(true);
  // Өөрөө мессеж илгээхэд заавал доош гүйлгэнэ — дээш уншиж байсан ч
  // өөрийн шинэ мессеж рүүгээ шууд очно.
  const forceScrollRef = useRef(false);
  // Сүүлд харсан мессежийн тоо — шинэ мессеж ирснийг танихдаа хэрэглэнэ.
  // (10 секунд тутамд шинэчлэгдэхэд мессеж ирээгүй бол гүйлгэхгүй.)
  const lastCountRef = useRef(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await listMessages();
      setMessages(data.messages);
      setTyping(data.typing);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Мессеж ачааллахад алдаа гарлаа.');
      // Сүлжээний түр алдаанд хуучин мессежүүдийг дэлгэцээс арилгахгүй —
      // дараагийн poll хүртэл хадгална (2026-12-02 засвар).
      setTyping([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Мессежийг 10 секунд тутамд шинэчилнэ.
  useEffect(() => {
    const t = window.setInterval(() => {
      void load();
    }, 10000);
    return () => window.clearInterval(t);
  }, [load]);

  // Typing заагчийг 3 секунд тутамд шинэчилнэ — мессежийн 10 секундын
  // poll-оос тусдаа, хөнгөн хүсэлт (зөвхөн бичиж буй хүмүүсийн нэр).
  useEffect(() => {
    const t = window.setInterval(() => {
      void getRoomTyping()
        .then(setTyping)
        .catch(() => {
          // Typing poll алдаа гарвал чимээгүй өнгөрнө.
        });
    }, 3000);
    return () => window.clearInterval(t);
  }, []);

  // Шинэ мессеж ирэхэд заавал доош гүйлгэнэ — хэн бичсэнээс үл хамааран
  // сүүлийн чатыг гараар скролдож харах шаардлагагүй. Мессеж ирээгүй
  // шинэчлэлт (10 секунд тутамд) бол гүйлгэхгүй.
  useEffect(() => {
    const grew = messages.length > lastCountRef.current;
    const force = forceScrollRef.current;
    forceScrollRef.current = false;
    lastCountRef.current = messages.length;
    if (firstLoadRef.current || grew || force) {
      firstLoadRef.current = false;
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const canDelete = (m: ChatMessage): boolean => {
    // Угтах мессеж — зөвхөн админ устгаж болно; жижиг админ нь гэрээ нь
    // бүрэн баталгаажсан үед л устгана (зохиогч байхгүй).
    if (m.kind === 'welcome')
      return user.role === 'admin' || (user.role === 'moderator' && user.agreementActive);
    return (
      m.author !== null &&
      (m.author.id === user.id ||
        user.role === 'admin' ||
        (user.role === 'moderator' && user.agreementActive))
    );
  };

  // Хамгийн сүүлийн угтах мессеж — чатын толгой дээр 1 цаг пиндэгдэнэ.
  // Угтах мессеж 60 минутын дараа устахаар баннер ч дагаж арилна; нэг цагт
  // хэдэн гишүүн орсон ч баннерт зөвхөн хамгийн сүүлийнх нь харагдана
  // (өмнөхүүд нь мессежийн урсгалд хэвээрээ байна).
  const latestWelcome = [...messages].reverse().find((m) => m.kind === 'welcome') ?? null;

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!draft.trim()) return;
    setError('');
    try {
      const msg = await sendMessage(draft.trim(), replyTo?.id ?? null);
      forceScrollRef.current = true;
      setMessages((prev) => [...prev, msg]);
      setDraft('');
      setReplyTo(null);
      setShowEmoji(false);
      // Илгээсний дараа өөрийн typing төлөвийг шууд арилгана.
      void typingClear('room').catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Мессеж илгээхэд алдаа гарлаа.');
    }
  }

  /** Бичлэг өөрчлөгдөх бүрд typing ping илгээнэ (2 секундэд нэг удаа).
      Бичлэг хоосон болвол төлөвийг шууд арилгана. */
  function onDraftChange(value: string): void {
    setDraft(value);
    if (!value.trim()) {
      void typingClear('room').catch(() => {});
      return;
    }
    const now = Date.now();
    if (now - lastPingRef.current >= 2000) {
      lastPingRef.current = now;
      void typingPing('room').catch(() => {});
    }
  }

  async function onDelete(m: ChatMessage): Promise<void> {
    if (!window.confirm('Энэ мессежийг устгах уу?')) return;
    try {
      await deleteMessage(m.id);
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Мессеж устгахад алдаа гарлаа.');
    }
  }

  function startEdit(m: ChatMessage): void {
    setEditingId(m.id);
    setEditDraft(m.content);
  }

  async function saveEdit(m: ChatMessage): Promise<void> {
    const text = editDraft.trim();
    if (!text) return;
    try {
      const updated = await editMessage(m.id, text);
      setMessages((prev) => prev.map((x) => (x.id === m.id ? updated : x)));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Мессеж засахад алдаа гарлаа.');
    }
  }

  async function onReact(m: ChatMessage, emoji: string): Promise<void> {
    try {
      const reactions = await toggleReaction('message', m.id, emoji);
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reactions } : x)));
    } catch {
      // Урвал дарахад алдаа гарвал чимээгүй өнгөрнө.
    }
  }

  return (
    <div className="chat-full">
      <div className="chat-full-head">
        <h2>💬 Нийтийн чат</h2>
        <span className="muted small">Хүн бүрд нээлттэй</span>
      </div>

      {latestWelcome && (
        <div className="welcome-pin">
          <span className="welcome-pin-text">📌 {latestWelcome.content}</span>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <div className="message-list chat-list" ref={listRef}>
        {messages.length === 0 && <p className="empty">Одоохондоо мессеж алга — хамгийн түрүүнд та бичээрэй! ✨</p>}
        {messages.map((m) => {
          // Угтах мессеж — төвд, аватаргүй, дулаан баярын загвартай.
          // Засах товч байхгүй (зохиогч байхгүй), урвал + хариулах боломжтой.
          if (m.kind === 'welcome') {
            return (
              <div key={m.id} className="message welcome-message">
                <div className="welcome-body">
                  <span className="welcome-text">{m.content}</span>
                  <span className="message-time">
                    {new Date(m.createdAt).toLocaleString('mn-MN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <ReactionBar reactions={m.reactions} onToggle={(e) => void onReact(m, e)} />
                </div>
                <div className="message-actions">
                  <button type="button" className="btn-ghost small" onClick={() => setReplyTo(m)} title="Хариулах">
                    ↩️
                  </button>
                  {canDelete(m) && (
                    <button type="button" className="btn-danger-ghost small" onClick={() => void onDelete(m)} title="Устгах">
                      ✕
                    </button>
                  )}
                </div>
              </div>
            );
          }
          const author = m.author;
          if (!author) return null;
          return (
            <div key={m.id} className={author.id === user.id ? 'message mine' : 'message'}>
              <Avatar user={author} showDot onClick={() => onViewProfile(author.id)} />
              <div className="message-body">
                <UserName user={author} />
                {m.replyTo && <ReplyQuoteView quote={m.replyTo} />}
                {editingId === m.id ? (
                  <div className="edit-box">
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      rows={2}
                      autoFocus
                    />
                    <div className="edit-actions">
                      <button type="button" className="btn-primary small" onClick={() => void saveEdit(m)} disabled={!editDraft.trim()}>
                        Хадгалах
                      </button>
                      <button type="button" className="btn-ghost small" onClick={() => setEditingId(null)}>
                        Цуцлах
                      </button>
                    </div>
                  </div>
                ) : (
                  <p
                    className={authorFontClass(author)}
                    style={author.textColor ? { color: author.textColor } : undefined}
                  >
                    {m.content}
                  </p>
                )}
                <span className="message-time">
                  {new Date(m.createdAt).toLocaleString('mn-MN', { hour: '2-digit', minute: '2-digit' })}
                  <EditedMark editedAt={m.editedAt} />
                </span>
                <ReactionBar reactions={m.reactions} onToggle={(e) => void onReact(m, e)} />
              </div>
              <div className="message-actions">
                <button type="button" className="btn-ghost small" onClick={() => setReplyTo(m)} title="Хариулах">
                  ↩️
                </button>
                {author.id === user.id && editingId !== m.id && (
                  <button type="button" className="btn-ghost small" onClick={() => startEdit(m)} title="Засах">
                    ✏️
                  </button>
                )}
                {canDelete(m) && (
                  <button type="button" className="btn-danger-ghost small" onClick={() => void onDelete(m)} title="Устгах">
                    ✕
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {replyTo && (
        <div className="reply-bar">
          <span>
            ↩️ <strong>{replyTo.author?.name ?? SYSTEM_NAME}</strong>-д хариулах: {replyTo.content.length > 80 ? `${replyTo.content.slice(0, 80)}…` : replyTo.content}
          </span>
          <button type="button" className="btn-ghost small" onClick={() => setReplyTo(null)} title="Цуцлах">
            ✕
          </button>
        </div>
      )}
      {typing.length > 0 && (
        <div className="typing-indicator" aria-live="polite">
          <span className="typing-dots">
            <i />
            <i />
            <i />
          </span>
          <span>
            {typing.map((t) => t.name).join(', ')} бичиж байна…
          </span>
        </div>
      )}
      <form className="message-form chat-form" onSubmit={submit}>
        <button type="button" className="btn-ghost" onClick={() => setShowEmoji((v) => !v)}>
          😊
        </button>
        <input
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder={replyTo ? 'Хариу бичих…' : 'Мессеж бичих…'}
        />
        <button type="submit" className="btn-primary" disabled={!draft.trim()}>
          Илгээх
        </button>
      </form>
      {showEmoji && (
        <EmojiPicker onPick={(e) => setDraft((d) => d + e)} onClose={() => setShowEmoji(false)} />
      )}
      <p className="muted small">💬 Мессежүүд 15 минутын дараа, угтах мессеж 1 цагийн дараа автоматаар устах болно. Постууд устахгүй.</p>
    </div>
  );
}
