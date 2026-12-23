import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, DragEndEvent, DragOverlay, PointerSensor, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { io, Socket } from 'socket.io-client';
import {
  Activity, Bell, CalendarDays, Check, ChevronDown, CircleUserRound, Clock3, Columns3, Inbox, Keyboard,
  LayoutDashboard, LogOut, MessageSquare, Moon, Paperclip, Plus, Search, Send, Settings, Sparkles, Sun,
  Trash2, UserPlus, Users, X, Zap,
} from 'lucide-react';

const API = (import.meta as any).env.VITE_API_URL || '';
type User = { id: string; name: string; email: string; avatar: string; role?: string };
type Card = { id: string; boardId: string; listId: string; title: string; description: string; labels: string[]; assignees: string[]; dueDate: string | null; position: number; attachments: { id: string; name: string; size: number }[] };
type List = { id: string; boardId: string; title: string; position: number; cards: Card[] };
type Board = { id: string; title: string; gradient: string };
type Member = User & { role: string };

const labelColors: Record<string, string> = {
  Frontend: 'bg-indigo-500/20 text-indigo-200', Backend: 'bg-teal-500/20 text-teal-200', Design: 'bg-pink-500/20 text-pink-200',
  Priority: 'bg-rose-500/25 text-rose-100', Research: 'bg-amber-500/20 text-amber-200', Marketing: 'bg-sky-500/20 text-sky-200',
  Setup: 'bg-emerald-500/20 text-emerald-200', Mobile: 'bg-violet-500/20 text-violet-200',
};
const api = async (path: string, opts: RequestInit = {}) => {
  const token = localStorage.getItem('flowsync_token');
  const r = await fetch(API + path, { ...opts, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
};

function Avatar({ user, size = 28 }: { user?: User; size?: number }) {
  if (!user) return null;
  return <img src={user.avatar} alt={user.name} title={user.name} className="rounded-full ring-2 ring-white/20 bg-white" style={{ width: size, height: size }} />;
}

function CardView({ card, members, onOpen, overlay }: { card: Card; members: Member[]; onOpen?: () => void; overlay?: boolean }) {
  const overdue = card.dueDate && new Date(card.dueDate) < new Date(new Date().toDateString());
  return (
    <div onClick={onOpen} className={`group cursor-pointer rounded-xl border border-white/10 bg-white p-3 shadow-sm transition hover:shadow-md dark:bg-[#1a2038] ${overlay ? 'rotate-2 shadow-2xl' : ''}`}>
      <div className="flex flex-wrap gap-1.5">
        {card.labels.map((l) => <span key={l} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${labelColors[l] || 'bg-slate-500/20 text-slate-200'}`}>{l}</span>)}
      </div>
      <p className="mt-2 text-sm font-semibold leading-snug text-slate-900 dark:text-white">{card.title}</p>
      {card.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{card.description}</p>}
      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[11px] font-medium">
          {card.dueDate && <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${overdue ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`}><CalendarDays size={12} />{card.dueDate.slice(5)}</span>}
          {card.attachments.length > 0 && <span className="inline-flex items-center gap-1 text-slate-500"><Paperclip size={12} />{card.attachments.length}</span>}
        </div>
        <div className="flex -space-x-1.5">{card.assignees.map((a) => <Avatar key={a} user={members.find((m) => m.id === a)} size={24} />)}</div>
      </div>
    </div>
  );
}

function SortableCard(props: { card: Card; members: Member[]; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.card.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }} {...attributes} {...listeners}>
      <CardView {...props} />
    </div>
  );
}

function Column({ list, members, onOpen, onAdd, readOnly }: { list: List; members: Member[]; onOpen: (c: Card) => void; onAdd: (listId: string, title: string) => void; readOnly: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'list:' + list.id });
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  return (
    <section ref={setNodeRef} className={`flex max-h-full w-[300px] shrink-0 flex-col rounded-2xl border p-2.5 backdrop-blur transition ${isOver ? 'border-teal-300/70 bg-white/25' : 'border-white/15 bg-slate-100/80 dark:bg-white/[0.07]'}`}>
      <header className="flex items-center justify-between px-1.5 pb-2 pt-1">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{list.title}</h3>
        <span className="rounded-full bg-slate-900/10 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-white/15 dark:text-white">{list.cards.length}</span>
      </header>
      <div className="scroll-thin flex flex-col gap-2 overflow-y-auto px-0.5 pb-1">
        <SortableContext items={list.cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {list.cards.map((c) => <SortableCard key={c.id} card={c} members={members} onOpen={() => onOpen(c)} />)}
        </SortableContext>
        {list.cards.length === 0 && <p className="rounded-xl border border-dashed border-slate-400/40 p-4 text-center text-xs text-slate-500 dark:text-slate-400">Drop cards here</p>}
      </div>
      {!readOnly && (adding ? (
        <form className="mt-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) { onAdd(list.id, title.trim()); setTitle(''); setAdding(false); } }}>
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Card title" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-white/15 dark:bg-[#1a2038] dark:text-white" />
          <div className="mt-2 flex gap-2">
            <button className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white">Add card</button>
            <button type="button" onClick={() => setAdding(false)} className="rounded-lg px-2 text-slate-500"><X size={18} /></button>
          </div>
        </form>
      ) : (
        <button onClick={() => setAdding(true)} className="mt-2 flex items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold text-slate-600 transition hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/10"><Plus size={16} /> Add a card</button>
      ))}
    </section>
  );
}

const demoBoard = [
  { title: 'Backlog', cards: [['Research competitor boards', 'Research'], ['Write launch announcement', 'Marketing']] },
  { title: 'In Progress', cards: [['Drag and drop with optimistic UI', 'Priority'], ['Socket.io presence and live updates', 'Backend']] },
  { title: 'Review', cards: [['Landing page hero mockup', 'Design']] },
  { title: 'Done', cards: [['JWT auth with roles', 'Backend'], ['Seed data and demo accounts', 'Setup']] },
];

function Landing({ onLogin }: { onLogin: (email: string, password: string) => void }) {
  const [email, setEmail] = useState('owner@flowsync.demo');
  const [password, setPassword] = useState('owner123');
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await onLogin(email, password); } catch (err: any) { setError(err.message); } };
  return (
    <div className="min-h-screen bg-[#070b18] text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(109,109,242,.45),transparent_70%)]" />
      <header className="relative mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2.5"><div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-teal-400"><Zap size={19} /></div><span className="text-lg font-extrabold tracking-tight">FlowSync</span></div>
        <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-semibold text-slate-300">Personal demo project</span>
      </header>
      <main className="relative mx-auto max-w-7xl px-6 pb-20 pt-10 lg:pt-16">
        <div className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-3 py-1 text-xs font-bold uppercase tracking-widest text-teal-300"><Sparkles size={13} /> Real time boards for small teams</p>
          <h1 className="mt-6 text-5xl font-black leading-[1.05] tracking-tight sm:text-6xl">Plan the work.<br /><span className="bg-gradient-to-r from-indigo-400 via-sky-300 to-teal-300 bg-clip-text text-transparent">Watch it move, live.</span></h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400">Workspaces, boards, drag and drop cards, comments, presence and notifications. Built with React, TypeScript, Node, Socket.io, PostgreSQL and Redis.</p>
        </div>

        <div className="mx-auto mt-12 max-w-5xl overflow-hidden rounded-2xl border border-white/15 bg-[#0d1328] shadow-2xl shadow-indigo-950/60">
          <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
            <span className="h-3 w-3 rounded-full bg-rose-400" /><span className="h-3 w-3 rounded-full bg-amber-400" /><span className="h-3 w-3 rounded-full bg-emerald-400" />
            <span className="ml-3 rounded-md bg-white/[0.06] px-3 py-1 text-xs text-slate-400">flowsync.app/board/website-launch</span>
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-teal-300"><span className="h-2 w-2 animate-pulse rounded-full bg-teal-400" /> 3 online</span>
          </div>
          <div className="grid gap-3 bg-gradient-to-br from-indigo-950 via-[#141b3d] to-teal-950 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {demoBoard.map((col) => (
              <div key={col.title} className="rounded-xl bg-white/[0.07] p-2.5">
                <p className="px-1 pb-2 text-xs font-bold uppercase tracking-wide text-slate-300">{col.title}</p>
                <div className="space-y-2">
                  {col.cards.map(([t, l]) => (
                    <div key={t} className="rounded-lg bg-white p-3 text-left shadow">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${labelColors[l] || 'bg-slate-200 text-slate-700'}`}>{l}</span>
                      <p className="mt-1.5 text-[13px] font-semibold leading-snug text-slate-900">{t}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-12 grid max-w-4xl gap-6 lg:grid-cols-[1fr_380px]">
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              [Columns3, 'Drag and drop, optimistic', 'Cards move instantly and sync to every teammate in the board room.'],
              [Users, 'Presence and live cursors', 'See who is online and where they are working, in real time.'],
              [Bell, 'Notifications and activity', 'Comments, moves and due dates land in one calm feed.'],
              [Keyboard, 'Keyboard first', 'Press slash to search, N for a new card, D for dark mode.'],
            ].map(([Icon, title, body]: any) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                <Icon className="text-teal-300" size={22} />
                <h3 className="mt-3 font-bold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">{body}</p>
              </div>
            ))}
          </div>
          <form onSubmit={submit} className="h-fit rounded-2xl border border-white/12 bg-white/[0.05] p-6">
            <h2 className="text-lg font-extrabold">Try the live demo</h2>
            <p className="mt-1 text-sm text-slate-400">Demo accounts are seeded. Pick a role or sign in.</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[['Owner', 'owner@flowsync.demo', 'owner123'], ['Member', 'member@flowsync.demo', 'member123'], ['Viewer', 'viewer@flowsync.demo', 'viewer123']].map(([label, e, p]) => (
                <button key={label} type="button" onClick={() => onLogin(e, p)} className="rounded-xl bg-white/[0.08] px-2 py-2.5 text-sm font-bold transition hover:bg-indigo-600">{label}</button>
              ))}
            </div>
            <input value={email} onChange={(e) => setEmail(e.target.value)} className="mt-4 w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-indigo-400" placeholder="Email" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-indigo-400" placeholder="Password" />
            {error && <p className="mt-2 text-sm text-rose-300">{error}</p>}
            <button className="mt-4 w-full rounded-xl bg-gradient-to-r from-indigo-500 to-teal-500 py-2.5 font-bold transition hover:opacity-90">Sign in</button>
          </form>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);
  const [board, setBoard] = useState<Board | null>(null);
  const [lists, setLists] = useState<List[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [dark, setDark] = useState(true);
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState<'none' | 'notifications' | 'activity' | 'invite'>('none');
  const [notifications, setNotifications] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [online, setOnline] = useState<{ name: string; userId: string }[]>([]);
  const [live, setLive] = useState(false);
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [dragCard, setDragCard] = useState<Card | null>(null);
  const [toast, setToast] = useState('');
  const [cursors, setCursors] = useState<Record<string, { x: number; y: number; name: string }>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const readOnly = user?.role === 'viewer';

  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  const showToast = (t: string) => { setToast(t); setTimeout(() => setToast(''), 3200); };

  const loadBoard = useCallback(async (boardId: string) => {
    const data = await api('/api/boards/' + boardId);
    setBoard(data.board); setLists(data.lists); setMembers(data.members);
  }, []);

  const login = async (email: string, password: string) => {
    const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    localStorage.setItem('flowsync_token', data.token);
    setUser(data.user);
    const ws = await api('/api/workspaces');
    setBoards(ws.boards);
    await loadBoard(ws.boards[0].id);
  };

  useEffect(() => {
    if (!localStorage.getItem('flowsync_token')) return;
    api('/api/me').then(async (d) => {
      setUser(d.user);
      const ws = await api('/api/workspaces');
      setBoards(ws.boards);
      await loadBoard(ws.boards[0].id);
    }).catch(() => localStorage.removeItem('flowsync_token'));
  }, [loadBoard]);

  useEffect(() => {
    if (!user || !board) return;
    api('/api/notifications').then((d) => setNotifications(d.notifications)).catch(() => {});
    api('/api/activity?boardId=' + board.id).then((d) => setActivity(d.activity)).catch(() => {});
    let socket: Socket | null = null;
    let poll: any = null;
    try {
      socket = io(API || window.location.origin, { auth: { token: localStorage.getItem('flowsync_token') }, timeout: 4000, reconnectionAttempts: 2 });
      socket.on('connect', () => { setLive(true); socket!.emit('board:join', { boardId: board.id, name: user.name }); });
      socket.on('presence', (d: any) => setOnline(d.online));
      socket.on('board:changed', () => loadBoard(board.id));
      socket.on('notification', (n: any) => { setNotifications((p) => [n, ...p]); showToast(n.text); });
      socket.on('cursor', (c: any) => setCursors((p) => ({ ...p, [c.userId]: c })));
      socket.on('connect_error', () => { setLive(false); setOnline([{ name: user.name, userId: user.id }, { name: 'Ayesha Khan', userId: 'demo' }]); });
    } catch { setLive(false); }
    poll = setInterval(() => { if (!socket?.connected) loadBoard(board.id).catch(() => {}); }, 15000);
    const move = (e: MouseEvent) => { if (socket?.connected) socket.emit('cursor', { x: e.clientX, y: e.clientY }); };
    window.addEventListener('mousemove', move);
    return () => { socket?.disconnect(); clearInterval(poll); window.removeEventListener('mousemove', move); };
  }, [user, board?.id]); // eslint-disable-line

  const filteredLists = useMemo(() => {
    if (!query.trim()) return lists;
    const q = query.toLowerCase();
    return lists.map((l) => ({ ...l, cards: l.cards.filter((c) => c.title.toLowerCase().includes(q) || c.labels.join(' ').toLowerCase().includes(q)) }));
  }, [lists, query]);

  const addCard = async (listId: string, title: string) => {
    const temp: Card = { id: 'temp' + Date.now(), boardId: board!.id, listId, title, description: '', labels: [], assignees: user ? [user.id] : [], dueDate: null, position: 99, attachments: [] };
    setLists((p) => p.map((l) => l.id === listId ? { ...l, cards: [...l.cards, temp] } : l));
    try { await api('/api/cards', { method: 'POST', body: JSON.stringify({ listId, title, assignees: temp.assignees }) }); await loadBoard(board!.id); }
    catch (e: any) { showToast(e.message); await loadBoard(board!.id); }
  };

  const onDragEnd = async (event: DragEndEvent) => {
    setDragCard(null);
    const { active, over } = event;
    if (!over || readOnly) return;
    const cardId = String(active.id);
    const overId = String(over.id);
    const targetListId = overId.startsWith('list:') ? overId.slice(5) : lists.find((l) => l.cards.some((c) => c.id === overId))?.id;
    if (!targetListId) return;
    const previous = lists;
    let moved: Card | undefined;
    const next = lists.map((l) => ({ ...l, cards: l.cards.filter((c) => { if (c.id === cardId) { moved = { ...c, listId: targetListId }; return false; } return true; }) }));
    if (!moved) return;
    const target = next.find((l) => l.id === targetListId)!;
    const overIndex = target.cards.findIndex((c) => c.id === overId);
    target.cards.splice(overIndex >= 0 ? overIndex : target.cards.length, 0, moved);
    target.cards.forEach((c, i) => { c.position = i; });
    setLists(next); // optimistic
    try { await api('/api/cards/' + cardId, { method: 'PATCH', body: JSON.stringify({ listId: targetListId, position: moved.position }) }); }
    catch (e: any) { setLists(previous); showToast('Move failed, card restored. ' + e.message); }
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key.toLowerCase() === 'd') setDark((d) => !d);
      if (e.key.toLowerCase() === 'n' && lists[0] && !readOnly) { const t = prompt('New card title'); if (t) addCard(lists[0].id, t); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [lists, readOnly]); // eslint-disable-line

  if (!user) return <Landing onLogin={login} />;
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-100 text-slate-900 dark:bg-[#070b18] dark:text-white">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#0d1328] lg:flex">
        <div className="flex items-center gap-2.5 px-1"><div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-teal-400 text-white"><Zap size={18} /></div><div><p className="font-extrabold leading-none">FlowSync</p><p className="mt-1 text-xs text-slate-500">Product Team</p></div></div>
        <p className="mt-7 px-1 text-[11px] font-bold uppercase tracking-widest text-slate-400">Boards</p>
        <nav className="mt-2 space-y-1">
          {boards.map((b) => (
            <button key={b.id} onClick={() => loadBoard(b.id)} className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${board?.id === b.id ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-white/[0.07]'}`}>
              <span className="h-4 w-4 rounded" style={{ background: b.gradient }} />{b.title}
            </button>
          ))}
          {!readOnly && <button onClick={async () => { const t = prompt('Board title'); if (!t) return; const d = await api('/api/boards', { method: 'POST', body: JSON.stringify({ title: t }) }); const ws = await api('/api/workspaces'); setBoards(ws.boards); setBoard(d.board); setLists(d.lists); setMembers(d.members); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.07]"><Plus size={16} /> New board</button>}
        </nav>
        <p className="mt-7 px-1 text-[11px] font-bold uppercase tracking-widest text-slate-400">Team</p>
        <div className="mt-2 space-y-2 px-1">
          {members.map((m) => <div key={m.id} className="flex items-center gap-2.5 text-sm"><Avatar user={m} size={28} /><span className="font-medium">{m.name}</span><span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold capitalize text-slate-500 dark:bg-white/10 dark:text-slate-300">{m.role}</span></div>)}
        </div>
        <div className="mt-auto rounded-2xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-500 dark:bg-white/[0.05] dark:text-slate-400">
          <p className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200"><Keyboard size={14} /> Shortcuts</p>
          <p className="mt-1">Slash search, N new card, D dark mode.</p>
          <p className="mt-2 inline-flex items-center gap-1.5 font-semibold">{live ? <><span className="h-2 w-2 rounded-full bg-teal-400" /> Socket.io live</> : <><span className="h-2 w-2 rounded-full bg-amber-400" /> Polling fallback</>}</p>
        </div>
      </aside>

      <main className="relative flex min-w-0 flex-1 flex-col" style={{ background: board?.gradient }}>
        <div className="absolute inset-0 bg-black/25" />
        {Object.values(cursors).map((c, i) => (
          <div key={i} className="pointer-events-none fixed z-40 transition-all duration-150" style={{ left: c.x, top: c.y }}>
            <div className="h-3 w-3 rotate-45 bg-teal-300" /><span className="ml-2 rounded-full bg-teal-500 px-2 py-0.5 text-[11px] font-bold text-white">{c.name}</span>
          </div>
        ))}
        <header className="relative z-10 flex flex-wrap items-center gap-3 px-4 py-3.5 text-white sm:px-6">
          <h1 className="text-xl font-extrabold tracking-tight">{board?.title}</h1>
          <span className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold">{online.length || members.length} online</span>
          <div className="flex -space-x-2">{members.map((m) => <Avatar key={m.id} user={m} size={30} />)}</div>
          <div className="relative ml-auto">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search cards  ( / )" className="w-52 rounded-xl border border-white/25 bg-black/30 py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-300 outline-none backdrop-blur focus:border-teal-300" />
          </div>
          <button onClick={() => setPanel(panel === 'notifications' ? 'none' : 'notifications')} className="relative rounded-xl bg-white/20 p-2.5 backdrop-blur hover:bg-white/30"><Bell size={18} />{unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-rose-500 text-[11px] font-bold">{unread}</span>}</button>
          <button onClick={() => setPanel(panel === 'activity' ? 'none' : 'activity')} className="rounded-xl bg-white/20 p-2.5 backdrop-blur hover:bg-white/30"><Activity size={18} /></button>
          {!readOnly && <button onClick={() => setPanel(panel === 'invite' ? 'none' : 'invite')} className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-sm font-bold text-slate-900"><UserPlus size={16} /> Invite</button>}
          <button onClick={() => setDark(!dark)} className="rounded-xl bg-white/20 p-2.5 backdrop-blur hover:bg-white/30">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          <div className="flex items-center gap-2"><Avatar user={user} size={32} /><div className="hidden leading-tight xl:block"><p className="text-sm font-bold">{user.name}</p><p className="text-xs capitalize text-white/75">{user.role}</p></div></div>
          <button title="Sign out" onClick={() => { localStorage.removeItem('flowsync_token'); setUser(null); }} className="rounded-xl bg-white/20 p-2.5 backdrop-blur hover:bg-white/30"><LogOut size={18} /></button>
        </header>

        {panel !== 'none' && (
          <div className="absolute right-4 top-[72px] z-30 w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl dark:border-white/10 dark:bg-[#12172e] dark:text-white">
            {panel === 'notifications' && <>
              <div className="flex items-center justify-between"><h3 className="font-extrabold">Notifications</h3><button className="text-xs font-bold text-indigo-500" onClick={async () => { await api('/api/notifications/read', { method: 'POST', body: '{}' }); setNotifications(notifications.map((n) => ({ ...n, read: true }))); }}>Mark all read</button></div>
              <div className="mt-3 space-y-2">{notifications.length === 0 && <p className="text-sm text-slate-500">Nothing yet.</p>}{notifications.map((n) => <p key={n.id} className={`rounded-xl p-3 text-sm ${n.read ? 'bg-slate-50 dark:bg-white/[0.04]' : 'bg-indigo-50 font-medium dark:bg-indigo-500/15'}`}>{n.text}</p>)}</div>
            </>}
            {panel === 'activity' && <>
              <h3 className="font-extrabold">Activity feed</h3>
              <div className="mt-3 space-y-3">{activity.map((a) => <div key={a.id} className="flex gap-2.5 text-sm"><Avatar user={a.actor} size={26} /><p><b>{a.actor?.name}</b> <span className="text-slate-500 dark:text-slate-400">{a.text}</span></p></div>)}</div>
            </>}
            {panel === 'invite' && <InviteForm onDone={(msg) => { showToast(msg); setPanel('none'); }} />}
          </div>
        )}

        <div className="scroll-thin relative z-10 flex flex-1 items-start gap-4 overflow-x-auto px-4 pb-5 sm:px-6">
          <DndContext sensors={sensors} onDragStart={(e) => setDragCard(lists.flatMap((l) => l.cards).find((c) => c.id === e.active.id) || null)} onDragEnd={onDragEnd}>
            {filteredLists.map((list) => <Column key={list.id} list={list} members={members} onOpen={setActiveCard} onAdd={addCard} readOnly={readOnly} />)}
            <DragOverlay>{dragCard ? <div className="w-[280px]"><CardView card={dragCard} members={members} overlay /></div> : null}</DragOverlay>
          </DndContext>
          {!readOnly && <button onClick={async () => { const t = prompt('List title'); if (!t || !board) return; await api(`/api/boards/${board.id}/lists`, { method: 'POST', body: JSON.stringify({ title: t }) }); await loadBoard(board.id); }} className="flex w-[260px] shrink-0 items-center gap-2 rounded-2xl bg-white/25 px-4 py-3 font-bold text-white backdrop-blur transition hover:bg-white/35"><Plus size={18} /> Add another list</button>}
        </div>
        {readOnly && <p className="relative z-10 mx-6 mb-4 rounded-xl bg-black/35 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur">Viewer role. You can browse and search, editing is disabled.</p>}
      </main>

      {activeCard && <CardModal card={activeCard} members={members} readOnly={readOnly} onClose={() => setActiveCard(null)} onSaved={async () => { await loadBoard(board!.id); }} showToast={showToast} />}
      {toast && <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-2xl"><Check size={16} className="text-teal-300" />{toast}</div>}
    </div>
  );
}

function InviteForm({ onDone }: { onDone: (msg: string) => void }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  return (
    <form onSubmit={async (e) => { e.preventDefault(); const d = await api('/api/invites', { method: 'POST', body: JSON.stringify({ email, role }) }); onDone(`Invite queued for ${email} through ${d.email.via}`); }}>
      <h3 className="font-extrabold">Invite to workspace</h3>
      <p className="mt-1 text-sm text-slate-500">Email goes through the BullMQ queue when Redis is connected, console fallback otherwise.</p>
      <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@email.com" className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/15 dark:bg-black/30" />
      <select value={role} onChange={(e) => setRole(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#12172e]">
        <option value="member">Member, can edit</option><option value="viewer">Viewer, read only</option>
      </select>
      <button className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 font-bold text-white"><Send size={16} /> Send invite</button>
    </form>
  );
}

function CardModal({ card, members, readOnly, onClose, onSaved, showToast }: { card: Card; members: Member[]; readOnly: boolean; onClose: () => void; onSaved: () => void; showToast: (t: string) => void }) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [dueDate, setDueDate] = useState(card.dueDate || '');
  const [labels, setLabels] = useState(card.labels.join(', '));
  const [assignees, setAssignees] = useState<string[]>(card.assignees);
  const [comments, setComments] = useState<any[]>([]);
  const [comment, setComment] = useState('');
  const [attachments, setAttachments] = useState(card.attachments);
  useEffect(() => { api(`/api/cards/${card.id}/comments`).then((d) => setComments(d.comments)).catch(() => {}); }, [card.id]);
  const save = async () => {
    await api('/api/cards/' + card.id, { method: 'PATCH', body: JSON.stringify({ title, description, dueDate: dueDate || null, labels: labels.split(',').map((s) => s.trim()).filter(Boolean), assignees }) });
    showToast('Card saved'); onSaved(); onClose();
  };
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 text-slate-900 shadow-2xl dark:bg-[#12172e] dark:text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <input disabled={readOnly} value={title} onChange={(e) => setTitle(e.target.value)} className="w-full bg-transparent text-xl font-extrabold outline-none" />
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-white/10"><X size={20} /></button>
        </div>
        <label className="mt-5 block text-xs font-bold uppercase tracking-widest text-slate-400">Description</label>
        <textarea disabled={readOnly} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-black/25" />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div><label className="text-xs font-bold uppercase tracking-widest text-slate-400">Due date</label>
            <input disabled={readOnly} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-black/25" /></div>
          <div><label className="text-xs font-bold uppercase tracking-widest text-slate-400">Labels, comma separated</label>
            <input disabled={readOnly} value={labels} onChange={(e) => setLabels(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-black/25" /></div>
        </div>
        <label className="mt-4 block text-xs font-bold uppercase tracking-widest text-slate-400">Assignees</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {members.map((m) => (
            <button key={m.id} disabled={readOnly} onClick={() => setAssignees(assignees.includes(m.id) ? assignees.filter((a) => a !== m.id) : [...assignees, m.id])}
              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-sm font-semibold ${assignees.includes(m.id) ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200' : 'border-slate-200 dark:border-white/10'}`}>
              <Avatar user={m} size={22} />{m.name}
            </button>
          ))}
        </div>
        <label className="mt-5 block text-xs font-bold uppercase tracking-widest text-slate-400">Attachments</label>
        <div className="mt-2 space-y-1.5">
          {attachments.map((a) => <p key={a.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-white/[0.05]"><Paperclip size={15} />{a.name}<span className="text-xs text-slate-400">{a.size ? Math.round(a.size / 1024) + ' KB' : ''}</span></p>)}
          {!readOnly && <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm font-semibold dark:border-white/20"><Plus size={15} /> Attach file
            <input type="file" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); const token = localStorage.getItem('flowsync_token'); const r = await fetch(`${API}/api/cards/${card.id}/attachments`, { method: 'POST', headers: { authorization: 'Bearer ' + token }, body: fd }); const att = await r.json(); setAttachments([...attachments, att]); onSaved(); }} />
          </label>}
        </div>
        <label className="mt-5 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400"><MessageSquare size={14} /> Comments</label>
        <div className="mt-2 space-y-3">
          {comments.map((c) => <div key={c.id} className="flex gap-2.5"><Avatar user={c.author} size={28} /><div className="rounded-2xl rounded-tl-md bg-slate-50 px-3.5 py-2.5 text-sm dark:bg-white/[0.05]"><b>{c.author?.name}</b><p className="mt-0.5 text-slate-600 dark:text-slate-300">{c.body}</p></div></div>)}
          {comments.length === 0 && <p className="text-sm text-slate-500">No comments yet.</p>}
        </div>
        {!readOnly && <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!comment.trim()) return; await api(`/api/cards/${card.id}/comments`, { method: 'POST', body: JSON.stringify({ body: comment }) }); setComment(''); const d = await api(`/api/cards/${card.id}/comments`); setComments(d.comments); }}>
          <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-black/25" />
          <button className="rounded-xl bg-indigo-600 px-4 font-bold text-white">Post</button>
        </form>}
        {!readOnly && <div className="mt-6 flex items-center justify-between">
          <button onClick={async () => { if (!confirm('Delete this card?')) return; await api('/api/cards/' + card.id, { method: 'DELETE' }); showToast('Card deleted'); onSaved(); onClose(); }} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Trash2 size={16} /> Delete</button>
          <button onClick={save} className="rounded-xl bg-gradient-to-r from-indigo-500 to-teal-500 px-5 py-2.5 font-bold text-white">Save changes</button>
        </div>}
      </div>
    </div>
  );
}
