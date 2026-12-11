import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { createClient } from '@supabase/supabase-js';
import type { Session } from '@supabase/supabase-js';
import { ArrowDownLeft, ArrowUpRight, Check, ChevronRight, Clipboard, House, ImagePlus, Inbox, LoaderCircle, LockKeyhole, LogOut, MessageCircleQuestion, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';

type PublicTheme = 'midnight' | 'pine' | 'daylight' | 'blush' | 'tide' | 'prism';
type Box = { id: string; title: string; slug: string; created_at: string; theme: PublicTheme; username: string; logoUrl?: string; demoOwner?: string };
type Question = { id: string; box_id: string; body: string; created_at: string };
type DemoStore = { boxes: Box[]; questions: Question[]; logos?: Record<string, string> };
const THEMES: { id: PublicTheme; name: string; mode: 'DARK' | 'LIGHT'; motion?: boolean }[] = [
  { id: 'midnight', name: 'Midnight', mode: 'DARK' },
  { id: 'pine', name: 'Pine', mode: 'DARK' },
  { id: 'daylight', name: 'Daylight', mode: 'LIGHT' },
  { id: 'blush', name: 'Blush', mode: 'LIGHT' },
  { id: 'tide', name: 'Tide', mode: 'LIGHT', motion: true },
  { id: 'prism', name: 'Prism', mode: 'LIGHT', motion: true },
];

const STORE_KEY = 'askany-demo-store';
const OWNER_KEY = 'askany-demo-owner';
const LOGO_BUCKET = 'brand-logos';
const MAX_LOGO_BYTES = 1024 * 1024;
const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = import.meta.env;
const supabase = VITE_SUPABASE_URL && VITE_SUPABASE_ANON_KEY
  ? createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
  : null;

function readStore(): DemoStore {
  try {
    const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{"boxes":[],"questions":[]}') as DemoStore;
    let migrated = false;
    const boxes = stored.boxes.map((box) => {
      const oldSlug = box.slug.match(/^([A-Za-z0-9]{1,12})-([a-z0-9]{6})$/);
      if (!box.demoOwner && oldSlug) {
        migrated = true;
        return { ...box, slug: makeBoxSlug(), demoOwner: oldSlug[1], theme: box.theme ?? 'midnight', username: box.username ?? '' };
      }
      return { ...box, theme: box.theme ?? 'midnight', username: box.username ?? '' };
    });
    const result = { ...stored, boxes, logos: stored.logos ?? {} };
    if (migrated) writeStore(result);
    return result;
  }
  catch { return { boxes: [], questions: [] }; }
}
function writeStore(store: DemoStore) { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
function getPublicLogoUrl(path: string) { return supabase?.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl ?? ''; }
function getDemoLogo(store: DemoStore, demoOwner: string) {
  const logos = store.logos ?? {};
  return logos[demoOwner] ?? Object.entries(logos).find(([owner]) => slugPart(owner) === demoOwner)?.[1] ?? '';
}
function fileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the logo file.'));
    reader.onerror = () => reject(new Error('Could not read the logo file.'));
    reader.readAsDataURL(file);
  });
}
function makeBoxSlug() { return crypto.randomUUID().replace(/-/g, ''); }
function slugPart(email: string) { return email.split('@')[0].replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'ask'; }
function dateLabel(date: string) { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(date)); }

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [demoOwner, setDemoOwner] = useState(() => localStorage.getItem(OWNER_KEY));
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [boxToDelete, setBoxToDelete] = useState<Box | null>(null);
  const [dashboardTab, setDashboardTab] = useState<'home' | 'inbox'>('home');
  const [publicBox, setPublicBox] = useState<Box | null>(null);
  const [publicRoute, setPublicRoute] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>(() => new URLSearchParams(window.location.search).get('mode') === 'signup' ? 'signup' : 'signin');
  const [title, setTitle] = useState('Ask me anything');
  const [username, setUsername] = useState('');
  const [logoPath, setLogoPath] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);
  const [question, setQuestion] = useState('');
  const [notice, setNotice] = useState('');
  const [sent, setSent] = useState(false);

  const ownerEmail = session?.user.email ?? (!supabase ? demoOwner : null);
  const activeBox = boxes.find((box) => box.id === selectedId) ?? boxes[0];
  const activeQuestions = questions.filter((item) => item.box_id === activeBox?.id);
  const publicUrl = activeBox ? `${window.location.origin}/box/${activeBox.slug}` : '';

  useEffect(() => setUsername(activeBox?.username ?? ''), [activeBox?.id, activeBox?.username]);

  useEffect(() => {
    if (publicRoute && publicBox) document.title = `${publicBox.title} | askany`;
  }, [publicRoute, publicBox?.title]);

  useEffect(() => {
    if (publicRoute || !ownerEmail) return;
    let cancelled = false;
    if (supabase && session?.user.id) {
      void supabase.from('profiles').select('logo_path').eq('user_id', session.user.id).maybeSingle().then(({ data }) => {
        if (cancelled) return;
        const path = data?.logo_path ?? '';
        setLogoPath(path);
        setLogoUrl(path ? getPublicLogoUrl(path) : '');
      });
    } else if (!supabase && demoOwner) {
      const store = readStore();
      const storedLogo = getDemoLogo(store, demoOwner);
      setLogoPath('');
      setLogoUrl(storedLogo);
    }
    return () => { cancelled = true; };
  }, [ownerEmail, session?.user.id, publicRoute, demoOwner]);

  useEffect(() => {
    if (!boxToDelete) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) setBoxToDelete(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [boxToDelete, busy]);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, current) => setSession(current));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const match = window.location.pathname.match(/^\/box\/([a-z0-9-]+)\/?$/i);
    setPublicRoute(Boolean(match));
    if (!match) { setLoading(false); return; }
    let cancelled = false;
    const loadBox = async () => {
      setLoading(true);
      if (supabase) {
        const { data } = await supabase.rpc('get_public_question_box', { p_slug: match[1] });
        const result = Array.isArray(data) ? data[0] : data;
        if (!cancelled && result) setPublicBox({ ...result, created_at: '', theme: result.theme ?? 'midnight', username: result.username ?? '', logoUrl: result.logo_path ? getPublicLogoUrl(result.logo_path) : '' } as Box);
      } else {
        const store = readStore();
        const result = store.boxes.find((box) => box.slug === match[1]);
        if (result) result.logoUrl = getDemoLogo(store, result.demoOwner ?? '');
        if (!cancelled && result) setPublicBox(result);
      }
      if (!cancelled) setLoading(false);
    };
    void loadBox();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (publicRoute || !ownerEmail) return;
    let cancelled = false;
    const loadInbox = async () => {
      setLoading(true);
      if (supabase && session?.user.id) {
        const { data, error } = await supabase.from('question_boxes').select('id,title,slug,created_at,theme,username').eq('user_id', session.user.id).order('created_at', { ascending: false });
        if (!cancelled && !error) {
          const ownBoxes = (data ?? []) as Box[];
          setBoxes(ownBoxes);
          if (ownBoxes.length) setSelectedId((id) => ownBoxes.some((box) => box.id === id) ? id : ownBoxes[0].id);
          const ids = ownBoxes.map((box) => box.id);
          if (ids.length) {
            const { data: received } = await supabase.from('questions').select('id,box_id,body,created_at').in('box_id', ids).order('created_at', { ascending: false });
            if (!cancelled) setQuestions((received ?? []) as Question[]);
          } else if (!cancelled) setQuestions([]);
        }
      } else if (!supabase && demoOwner) {
        const store = readStore();
        const ownBoxes = store.boxes.filter((box) => box.demoOwner === demoOwner || box.demoOwner === slugPart(demoOwner) || (!box.demoOwner && box.slug.startsWith(`${slugPart(demoOwner)}-`)));
        if (!cancelled) {
          setBoxes(ownBoxes);
          setQuestions(store.questions.filter((q) => ownBoxes.some((box) => box.id === q.box_id)));
          if (ownBoxes.length) setSelectedId((id) => ownBoxes.some((box) => box.id === id) ? id : ownBoxes[0].id);
        }
      }
      if (!cancelled) setLoading(false);
    };
    void loadInbox();
    return () => { cancelled = true; };
  }, [ownerEmail, session, publicRoute]);

  async function handleAuth(event: FormEvent) {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) return;
    setBusy(true); setNotice('');
    if (supabase) {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: cleanEmail, password });
        setNotice(error ? error.message : data.session ? 'Account created.' : 'Account created. Check your email to confirm it.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        setNotice(error ? error.message : 'Signed in.');
      }
    } else {
      localStorage.setItem(OWNER_KEY, cleanEmail);
      setDemoOwner(cleanEmail);
      setNotice('Demo access is stored only on this device.');
    }
    setBusy(false);
  }

  async function createBox(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !ownerEmail) return;
    setBusy(true);
    const slug = makeBoxSlug();
    if (supabase && session?.user.id) {
      const { data, error } = await supabase.from('question_boxes').insert({ user_id: session.user.id, title: title.trim(), slug, theme: 'midnight', username: '' }).select('id,title,slug,created_at,theme,username').single();
      if (error) setNotice(error.message);
      else if (data) { setBoxes((current) => [data as Box, ...current]); setSelectedId(data.id); }
    } else {
      const created: Box = { id: crypto.randomUUID(), title: title.trim(), slug, created_at: new Date().toISOString(), theme: 'midnight', username: '', demoOwner: ownerEmail };
      const store = readStore(); store.boxes.unshift(created); writeStore(store);
      setBoxes((current) => [created, ...current]); setSelectedId(created.id);
    }
    setTitle('Ask me anything'); setBusy(false);
  }

  async function deleteBox() {
    if (!boxToDelete || busy) return;
    const deletedId = boxToDelete.id;
    setBusy(true); setNotice('');
    if (supabase && session?.user.id) {
      const { error } = await supabase.from('question_boxes').delete().eq('id', deletedId);
      if (error) {
        setNotice(error.message);
        setBusy(false);
        return;
      }
    } else {
      const store = readStore();
      store.boxes = store.boxes.filter((box) => box.id !== deletedId);
      store.questions = store.questions.filter((question) => question.box_id !== deletedId);
      writeStore(store);
    }
    const remainingBoxes = boxes.filter((box) => box.id !== deletedId);
    setBoxes(remainingBoxes);
    setQuestions((current) => current.filter((question) => question.box_id !== deletedId));
    if (selectedId === deletedId) setSelectedId(remainingBoxes[0]?.id ?? '');
    setBoxToDelete(null);
    setNotice('Question box deleted.');
    setBusy(false);
  }

  async function submitQuestion(event: FormEvent) {
    event.preventDefault();
    if (!publicBox || !question.trim()) return;
    setBusy(true); setNotice('');
    let submitted = false;
    if (supabase) {
      const { error } = await supabase.rpc('submit_anonymous_question', { p_slug: publicBox.slug, p_body: question.trim() });
      if (error) setNotice(error.message);
      else { setSent(true); submitted = true; }
    } else {
      const store = readStore();
      store.questions.unshift({ id: crypto.randomUUID(), box_id: publicBox.id, body: question.trim(), created_at: new Date().toISOString() });
      writeStore(store); setSent(true); submitted = true;
    }
    if (submitted) setQuestion('');
    setBusy(false);
  }

  async function updateTheme(theme: PublicTheme) {
    if (!activeBox || activeBox.theme === theme) return;
    setBusy(true); setNotice('');
    if (supabase && session?.user.id) {
      const { error } = await supabase.from('question_boxes').update({ theme }).eq('id', activeBox.id);
      if (error) {
        setNotice(error.message);
        setBusy(false);
        return;
      }
    } else {
      const store = readStore();
      const box = store.boxes.find((item) => item.id === activeBox.id);
      if (box) { box.theme = theme; writeStore(store); }
    }
    setBoxes((current) => current.map((box) => box.id === activeBox.id ? { ...box, theme } : box));
    setBusy(false);
  }

  async function saveUsername(event: FormEvent) {
    event.preventDefault();
    if (!activeBox) return;
    const nextUsername = username.trim().replace(/^@/, '');
    if (nextUsername && !/^[A-Za-z0-9_.-]{2,24}$/.test(nextUsername)) {
      setNotice('Use 2–24 letters, numbers, dots, underscores, or hyphens.');
      return;
    }
    setBusy(true); setNotice('');
    if (supabase && session?.user.id) {
      const { error } = await supabase.from('question_boxes').update({ username: nextUsername }).eq('id', activeBox.id);
      if (error) {
        setNotice(error.message);
        setBusy(false);
        return;
      }
    } else {
      const store = readStore();
      const box = store.boxes.find((item) => item.id === activeBox.id);
      if (!box) {
        setNotice('Question box not found.');
        setBusy(false);
        return;
      }
      box.username = nextUsername;
      writeStore(store);
    }
    setBoxes((current) => current.map((box) => box.id === activeBox.id ? { ...box, username: nextUsername } : box));
    setNotice(nextUsername ? 'Public username saved.' : 'Public username removed.');
    setBusy(false);
  }

  async function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setNotice('Choose a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setNotice('Logo must be 1 MB or smaller.');
      return;
    }

    setLogoBusy(true); setNotice('');
    if (supabase && session?.user.id) {
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/webp' ? 'webp' : 'png';
      const path = `${session.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from(LOGO_BUCKET).upload(path, file, { contentType: file.type, cacheControl: '3600' });
      if (uploadError) {
        setNotice(uploadError.message);
        setLogoBusy(false);
        return;
      }
      const { error: profileError } = await supabase.from('profiles').upsert({ user_id: session.user.id, logo_path: path }, { onConflict: 'user_id' });
      if (profileError) {
        await supabase.storage.from(LOGO_BUCKET).remove([path]);
        setNotice(profileError.message);
        setLogoBusy(false);
        return;
      }
      if (logoPath) await supabase.storage.from(LOGO_BUCKET).remove([logoPath]);
      setLogoPath(path);
      setLogoUrl(getPublicLogoUrl(path));
    } else if (!supabase && demoOwner) {
      try {
        const dataUrl = await fileAsDataUrl(file);
        const store = readStore();
        store.logos = { ...store.logos, [demoOwner]: dataUrl };
        writeStore(store);
        setLogoUrl(dataUrl);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Could not save the logo.');
        setLogoBusy(false);
        return;
      }
    }
    setNotice('Logo updated on all public links.');
    setLogoBusy(false);
  }

  async function removeLogo() {
    if (!logoUrl || logoBusy) return;
    setLogoBusy(true); setNotice('');
    if (supabase && session?.user.id) {
      const { error } = await supabase.from('profiles').update({ logo_path: null }).eq('user_id', session.user.id);
      if (error) {
        setNotice(error.message);
        setLogoBusy(false);
        return;
      }
      if (logoPath) await supabase.storage.from(LOGO_BUCKET).remove([logoPath]);
    } else if (!supabase && demoOwner) {
      const store = readStore();
      delete store.logos?.[demoOwner];
      delete store.logos?.[slugPart(demoOwner)];
      writeStore(store);
    }
    setLogoPath('');
    setLogoUrl('');
    setNotice('Logo removed from all public links.');
    setLogoBusy(false);
  }

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
      localStorage.removeItem(OWNER_KEY);
      setDemoOwner(null);
    }
    else { localStorage.removeItem(OWNER_KEY); setDemoOwner(null); setBoxes([]); setQuestions([]); }
  }
  async function copyLink() {
    await navigator.clipboard.writeText(publicUrl);
    setNotice('Link copied to clipboard.');
    window.setTimeout(() => setNotice(''), 2600);
  }

  if (publicRoute) return <main className={`public-page theme-${publicBox?.theme ?? 'midnight'}`}>
    <div className="public-wrap">{loading ? <div className="center-state"><LoaderCircle className="spin" /> Loading question box</div> : publicBox ? <section className="public-card">
      <span className="eyebrow"><i className="live-dot" /> anonymous question box</span>
      {publicBox.logoUrl ? <img className="public-owner-logo" src={publicBox.logoUrl} alt="" /> : <div className="public-owner-fallback" role="img" aria-label="askany"><span>ask</span><strong>any</strong></div>}
      <h1>{publicBox.title}</h1>{publicBox.username && <p className="creator-handle">from <strong>@{publicBox.username}</strong></p>}<p className="public-intro">Your question is anonymous. Only the box owner can read it.</p>
      {sent ? <div className="sent-state"><span className="sent-icon"><Check size={23} /></span><h2>Question sent.</h2><p>Your question was sent anonymously.</p><button className="text-button" onClick={() => { setSent(false); setNotice(''); }}>Send another <ArrowUpRight size={15} /></button></div> : <form onSubmit={submitQuestion} className="question-form">
        <label htmlFor="question">Your question</label><textarea id="question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="What have you always wanted to ask?" maxLength={1000} required rows={5} />
        <div className="form-foot"><span>{question.length}/1000</span><button className="button button-primary" disabled={busy || !question.trim()}>{busy ? <LoaderCircle className="spin" size={17} /> : <Send size={16} />} Send anonymously</button></div>
        {notice && <p className="form-notice">{notice}</p>}
      </form>}
      <div className="privacy-note"><span className="privacy-note-copy"><span>✳</span> No account is needed to send a question.</span><a className="public-create-link" href="/?mode=signup">Create your own box <ArrowUpRight size={14} /></a></div>
    </section> : <section className="not-found"><span className="not-found-icon"><MessageCircleQuestion /></span><h1>This box isn't here.</h1><p>The link may be old or the box may have been removed.</p><a className="button button-secondary" href="/">Create your own box <ArrowUpRight size={16} /></a></section>}</div>
    {!publicBox && <footer className="public-footer">Questions are delivered to the box owner.</footer>}
  </main>;

  return <main className="app-shell">
    <header className="topbar"><a className="wordmark" href="/"><span>ask</span><span className="wordmark-any">any</span></a><div className="topbar-right"><span className="topbar-caption">ANONYMOUS QUESTION BOX</span>{ownerEmail && <button className="icon-button" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={17} /></button>}</div></header>
    {!ownerEmail ? <div className="welcome-layout">
      <section className="welcome-copy"><div className="eyebrow"><i className="live-dot" /> NO ACCOUNT NEEDED TO SEND</div><h1>Anonymous<br /><span className="accent-word">question box.</span></h1><p className="welcome-description">Create a box and share its link. Visitors can send questions without signing in; only you can read the inbox.</p><div className="welcome-aside"><ArrowDownLeft size={17} /><span>Sign in with email and password.<br />No password for question senders.</span></div></section>
      <section className="signin-panel"><div className="panel-heading"><span className="panel-index">01 / ACCOUNT</span><Sparkles size={18} /></div><h2>{authMode === 'signin' ? 'Sign in to your box' : 'Create your box'}</h2><p>{authMode === 'signin' ? 'Enter your email and password to continue.' : 'Create an account with your email and a password.'}</p>
        <div className="auth-modes" role="group" aria-label="Account mode"><button type="button" className={authMode === 'signin' ? 'auth-mode selected' : 'auth-mode'} aria-pressed={authMode === 'signin'} onClick={() => { setAuthMode('signin'); setNotice(''); }}>Sign in</button><button type="button" className={authMode === 'signup' ? 'auth-mode selected' : 'auth-mode'} aria-pressed={authMode === 'signup'} onClick={() => { setAuthMode('signup'); setNotice(''); }}>Create account</button></div>
        <form onSubmit={handleAuth} className="signin-form"><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /><label htmlFor="password">Password</label><input id="password" type="password" autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} minLength={8} placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} required /><button className="button button-primary button-wide" disabled={busy || password.length < 8}>{busy ? <LoaderCircle className="spin" size={17} /> : authMode === 'signup' ? <>Create account <ChevronRight size={17} /></> : <>Sign in <ChevronRight size={17} /></>}</button></form>
        {notice && <p className="form-notice">{notice}</p>}{!supabase && <div className="demo-hint"><i className="demo-dot" /> Demo mode <span>Sign-in data stays on this device.</span></div>}
        <div className="panel-bottom"><span>OWNER-ONLY INBOX</span><span>✳</span><span>PUBLIC SHARE LINK</span></div>
      </section><div className="welcome-footnote"><span>01</span> Create a box. Share its link. Read the questions.</div><div className="decor-orbit" aria-hidden="true">?</div>
    </div> : <div className="dashboard">
      <section className="dashboard-heading"><div><div className="eyebrow"><i className="live-dot" /> YOUR WORKSPACE</div><h1>Workspace<span className="accent-word">.</span></h1><p>Manage your share links and read incoming questions.</p></div><div className="owner-chip"><span>{ownerEmail.slice(0, 1).toUpperCase()}</span>{ownerEmail}</div></section>
      <nav className="dashboard-tabs" aria-label="Workspace">
        <button className={dashboardTab === 'home' ? 'dashboard-tab selected' : 'dashboard-tab'} aria-current={dashboardTab === 'home' ? 'page' : undefined} onClick={() => setDashboardTab('home')}><House size={16} /> Home</button>
        <button className={dashboardTab === 'inbox' ? 'dashboard-tab selected' : 'dashboard-tab'} aria-current={dashboardTab === 'inbox' ? 'page' : undefined} onClick={() => setDashboardTab('inbox')}><Inbox size={16} /> Inbox <span className="tab-count">{activeQuestions.length}</span></button>
      </nav>
      {dashboardTab === 'home' ? <div className="home-grid">
        <section className="home-boxes">
          <div className="section-title"><div><span className="section-number">01</span><h2>Your question boxes</h2></div></div>
          {activeBox ? <>
            <article className="home-box-card">
              <div className="inbox-box-title"><div className="inbox-symbol"><MessageCircleQuestion size={20} /></div><div><h3>{activeBox.title}</h3><span>Created {dateLabel(activeBox.created_at)}</span></div><span className="box-live"><i className="live-dot" /> LIVE</span></div>
              <div className="creator-setting"><div className="creator-setting-copy"><strong>Public username</strong><span>Shown on this page. Logo appears on all your links.</span></div><div className="brand-logo-control"><span className="brand-logo-preview">{logoUrl ? <img src={logoUrl} alt="Your logo" /> : <ImagePlus size={18} />}</span><label className="button button-secondary brand-logo-upload" htmlFor="brand-logo-file">{logoBusy ? <LoaderCircle className="spin" size={14} /> : logoUrl ? 'Change logo' : 'Add logo'}<input id="brand-logo-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void uploadLogo(event)} disabled={logoBusy} /></label>{logoUrl && <button className="icon-button brand-logo-remove" type="button" title="Remove logo from all links" aria-label="Remove logo from all links" onClick={() => void removeLogo()} disabled={logoBusy}><X size={15} /></button>}</div><form className="creator-username-form" onSubmit={saveUsername}><div className="username-control"><span aria-hidden="true">@</span><input id="box-username" aria-label="Public username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="yourname" maxLength={25} pattern="@?[A-Za-z0-9_.\-]{2,24}" autoComplete="username" title="Use 2–24 letters, numbers, dots, underscores, or hyphens. You can include @." /></div><button className="button button-secondary" disabled={busy || username.trim().replace(/^@/, '') === (activeBox.username ?? '')}>{busy ? <LoaderCircle className="spin" size={16} /> : 'Save'}</button></form></div>
              <p className="home-box-copy">Share this link to receive anonymous questions in your private inbox.</p>
              <div className="share-link"><span>{publicUrl.replace(/^https?:\/\//, '')}</span><button className="icon-button copy-button" aria-label="Copy question box link" title="Copy link" onClick={copyLink}><Clipboard size={16} /></button></div>
              <div className="home-box-actions"><button className="button button-primary" onClick={copyLink}><Clipboard size={16} /> Copy link</button><a className="button button-secondary" href={`/box/${activeBox.slug}`} target="_blank" rel="noreferrer">Preview public box <ArrowUpRight size={14} /></a><button type="button" className="icon-button delete-box-action" aria-label={`Delete ${activeBox.title} question box`} title="Delete question box" onClick={() => setBoxToDelete(activeBox)}><Trash2 size={16} /></button></div>
            </article>
            {boxes.length > 1 && <div className="other-boxes"><span className="panel-index">YOUR BOXES</span>{boxes.map((box) => <button key={box.id} className={`box-switch ${box.id === activeBox.id ? 'selected' : ''}`} onClick={() => setSelectedId(box.id)}><span>{box.title}</span><ChevronRight size={15} /></button>)}</div>}
          </> : <div className="empty-inbox first-box"><span className="empty-icon"><MessageCircleQuestion size={22} /></span><h3>Your inbox is waiting.</h3><p>Create a question box here, then share its link.</p></div>}
        </section>
        <aside className="home-side">
          <section className="create-panel"><div className="section-title"><div><span className="section-number">02</span><h2>Make a box</h2></div><Plus size={19} /></div><p>Name a new question box.</p><form onSubmit={createBox} className="create-form"><label htmlFor="box-title">Box name</label><input id="box-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} required /><button className="button button-primary button-wide" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <>Create question box <ArrowUpRight size={16} /></>}</button></form></section>
          <section className="theme-panel"><div className="section-title"><div><span className="section-number">03</span><h2>Link theme</h2></div></div><p>Choose a look for your public page.</p><div className="theme-options" role="group" aria-label="Public question page theme">{THEMES.map((theme) => <button type="button" key={theme.id} className={`theme-option ${theme.motion ? 'theme-option-motion' : ''} ${activeBox?.theme === theme.id ? 'selected' : ''}`} aria-pressed={activeBox?.theme === theme.id} disabled={!activeBox || busy} onClick={() => void updateTheme(theme.id)}><span className={`theme-swatch swatch-${theme.id}`}><i /><i /></span><span className="theme-option-label"><strong>{theme.name}</strong><small>{theme.mode}{theme.motion ? ' · MOTION' : ''}</small></span>{activeBox?.theme === theme.id && <Check size={14} />}</button>)}</div>{!activeBox && <p className="theme-hint">Create a box to choose its theme.</p>}</section>
        </aside>
      </div> : <div className="inbox-layout">
        <section className="inbox-section">
          <div className="section-title"><div><span className="section-number">01</span><h2>Received questions</h2></div><span className="count-label">{activeQuestions.length} {activeQuestions.length === 1 ? 'QUESTION' : 'QUESTIONS'}</span></div>
          <div className="private-note"><LockKeyhole size={17} /><div><strong>Only you can see these messages.</strong><span>People with your link can send questions, but only your account can read them.</span></div></div>
          {boxes.length > 1 && <div className="other-boxes inbox-boxes"><span className="panel-index">FILTER BY BOX</span>{boxes.map((box) => <button key={box.id} className={`box-switch ${box.id === activeBox?.id ? 'selected' : ''}`} onClick={() => setSelectedId(box.id)}><span>{box.title}</span><ChevronRight size={15} /></button>)}</div>}
          {loading ? <div className="empty-inbox"><LoaderCircle className="spin" size={22} /></div> : activeBox ? activeQuestions.length ? <div className="question-list">{activeQuestions.map((item) => <article className="question-item" key={item.id}><span className="question-avatar"><MessageCircleQuestion size={17} /></span><div className="question-content"><div className="question-meta"><span className="question-sender">Anonymous sender</span><time dateTime={item.created_at}>{dateLabel(item.created_at)}</time></div><p>{item.body}</p></div></article>)}</div> : <div className="empty-inbox"><span className="empty-icon"><MessageCircleQuestion size={22} /></span><h3>No questions yet.</h3><p>Questions sent to this box will show up here. Visitors can't read this inbox.</p></div> : <div className="empty-inbox first-box"><span className="empty-icon"><MessageCircleQuestion size={22} /></span><h3>Create your first box.</h3><p>Your received questions will appear here, visible only to you.</p><button className="text-button" onClick={() => setDashboardTab('home')}>Go to Home <ArrowUpRight size={15} /></button></div>}
        </section>
      </div>}
      {notice && <div className="toast"><Check size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
      <footer className="dashboard-footer"><span>ASKANY / YOUR QUESTION BOX</span><span>OWNER-ONLY INBOX ✳</span></footer>
      {boxToDelete && <div className="confirm-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setBoxToDelete(null); }}><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-box-title" aria-describedby="delete-box-description"><span className="confirm-icon"><Trash2 size={19} /></span><h2 id="delete-box-title">Delete “{boxToDelete.title}”?</h2><p id="delete-box-description">This permanently deletes the box and all questions in it. Its public link will stop working.</p><div className="confirm-actions"><button type="button" className="button button-secondary" autoFocus disabled={busy} onClick={() => setBoxToDelete(null)}>Cancel</button><button type="button" className="button button-danger" disabled={busy} onClick={() => void deleteBox()}>{busy ? <LoaderCircle className="spin" size={16} /> : <Trash2 size={15} />} Delete box</button></div></section></div>}
    </div>}
  </main>;
}