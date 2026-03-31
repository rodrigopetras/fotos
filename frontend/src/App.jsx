import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Bell, Camera, ChevronsLeft, ChevronsRight, Download, Edit3, Heart, Image, LogOut, MessageCircle, Plus, Printer, Search, Shield, Smile, Star, Trash2, Users, Clock } from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const LOGO_URL = 'https://upload.wikimedia.org/wikipedia/commons/8/8e/Bras%C3%A3o_da_fam%C3%ADlia_Ara%C3%BAjo.png';
const EMOJIS = [
  { key: 'amor', label: 'Amor', Icon: Heart },
  { key: 'felicidade', label: 'Felicidade', Icon: Smile },
  { key: 'estrela', label: 'Estrela', Icon: Star },
  { key: 'emocao', label: 'Emoção', Icon: Heart },
  { key: 'saudade', label: 'Saudade', Icon: Heart },
  { key: 'alegria', label: 'Alegria', Icon: Smile },
];

async function request(path, { method = 'GET', token, body, formData } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: formData || (body ? JSON.stringify(body) : undefined),
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error(data.error || 'Erro na requisição');
  return data;
}

function groupThemes(albums) {
  const grouped = {};
  albums.forEach(album => {
    album.photos.forEach(photo => {
      (photo.tags || []).forEach(tag => {
        grouped[tag] ||= [];
        grouped[tag].push({ ...photo, albumTitle: album.title });
      });
    });
  });
  return grouped;
}

function buildTimeline(albums) {
  return albums.flatMap(album => album.photos.map(photo => ({ ...photo, albumTitle: album.title })))
    .sort((a, b) => new Date(b.photo_date) - new Date(a.photo_date));
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('album_token') || '');
  const [user, setUser] = useState(null);
  const [albums, setAlbums] = useState([]);
  const [users, setUsers] = useState([]);
  const [tab, setTab] = useState('albums');
  const [selectedAlbumId, setSelectedAlbumId] = useState(null);
  const [search, setSearch] = useState('');
  const [login, setLogin] = useState({ username: 'familia', password: 'familia' });
  const [register, setRegister] = useState({ name: '', username: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    if (token) loadAll();
  }, [token]);

  async function loadAll() {
    try {
      const me = await request('/api/auth/me', { token });
      setUser(me.user);
      const loadedAlbums = await request('/api/albums', { token });
      setAlbums(loadedAlbums);
      setSelectedAlbumId(loadedAlbums[0]?.id || null);
      if (me.user.role === 'admin') {
        const loadedUsers = await request('/api/users', { token });
        setUsers(loadedUsers);
      }
      pushNotification('Dados atualizados.');
    } catch (e) {
      setError(e.message);
      logout();
    }
  }

  function pushNotification(message) {
    setNotifications(prev => [{ id: Date.now() + Math.random(), message, date: new Date().toLocaleString('pt-BR') }, ...prev].slice(0, 20));
  }

  async function doLogin(e) {
    e.preventDefault();
    try {
      const data = await request('/api/auth/login', { method: 'POST', body: login });
      setToken(data.token);
      localStorage.setItem('album_token', data.token);
      setError('');
      pushNotification('Login realizado com sucesso.');
    } catch (e) {
      setError(e.message);
    }
  }

  async function doRegister(e) {
    e.preventDefault();
    try {
      const data = await request('/api/auth/register', { method: 'POST', body: register });
      setToken(data.token);
      localStorage.setItem('album_token', data.token);
      setError('');
      pushNotification(data.message || 'Cadastro concluído.');
    } catch (e) {
      setError(e.message);
    }
  }

  function logout() {
    localStorage.removeItem('album_token');
    setToken('');
    setUser(null);
    setAlbums([]);
    setUsers([]);
    setSelectedAlbumId(null);
  }

  async function createAlbum() {
    const title = prompt('Título do álbum:');
    if (!title) return;
    const description = prompt('Descrição do álbum:') || '';
    const album = await request('/api/albums', { method: 'POST', token, body: { title, description } });
    setAlbums(prev => [album, ...prev]);
    setSelectedAlbumId(album.id);
    pushNotification('Álbum criado.');
  }

  async function updateAlbum(albumId, body) {
    const updated = await request(`/api/albums/${albumId}`, { method: 'PUT', token, body });
    setAlbums(prev => prev.map(a => a.id === albumId ? updated : a));
    pushNotification('Álbum atualizado.');
  }

  async function deleteAlbum(albumId) {
    if (!confirm('Excluir este álbum?')) return;
    await request(`/api/albums/${albumId}`, { method: 'DELETE', token });
    setAlbums(prev => prev.filter(a => a.id !== albumId));
    setSelectedAlbumId(null);
    pushNotification('Álbum excluído.');
  }

  async function refreshAlbums() {
    const loaded = await request('/api/albums', { token });
    setAlbums(loaded);
    if (!loaded.find(a => a.id === selectedAlbumId)) setSelectedAlbumId(loaded[0]?.id || null);
  }

  const filteredAlbums = albums.filter(a => {
    const term = search.toLowerCase();
    return a.title.toLowerCase().includes(term) || a.description.toLowerCase().includes(term) || a.photos.some(p => p.description.toLowerCase().includes(term) || (p.tags || []).join(' ').toLowerCase().includes(term));
  });
  const selectedAlbum = filteredAlbums.find(a => a.id === selectedAlbumId) || albums.find(a => a.id === selectedAlbumId) || null;
  const themes = useMemo(() => groupThemes(albums), [albums]);
  const timeline = useMemo(() => buildTimeline(albums), [albums]);

  if (!token || !user) {
    return (
      <div className="auth-page">
        <div className="hero">
          <div>
            <div className="brand"><img src={LOGO_URL} alt="Logo" /><div><h1>Álbum Virtual Familiar</h1><p>Versão completa com frontend + backend.</p></div></div>
            <div className="features">
              <Feature icon={<Image size={18} />} title="Álbuns" text="Crie, edite e visualize suas memórias." />
              <Feature icon={<Clock size={18} />} title="Timeline" text="Memórias organizadas por data." />
              <Feature icon={<MessageCircle size={18} />} title="Interação" text="Comentários e emojis por foto." />
              <Feature icon={<Shield size={18} />} title="Admin" text="Exclusão de usuários e álbuns pelo admin." />
            </div>
          </div>
          <div className="panels">
            <form className="panel" onSubmit={doLogin}>
              <h2>Entrar</h2>
              <input value={login.username} onChange={e => setLogin({ ...login, username: e.target.value })} placeholder="Usuário" />
              <input type="password" value={login.password} onChange={e => setLogin({ ...login, password: e.target.value })} placeholder="Senha" />
              <button type="submit">Entrar</button>
              <div className="hint">Usuário: familia / familia<br />Admin: admin / Ale@2020$$</div>
            </form>
            <form className="panel" onSubmit={doRegister}>
              <h2>Criar conta</h2>
              <input value={register.name} onChange={e => setRegister({ ...register, name: e.target.value })} placeholder="Nome" />
              <input value={register.username} onChange={e => setRegister({ ...register, username: e.target.value })} placeholder="Usuário" />
              <input value={register.email} onChange={e => setRegister({ ...register, email: e.target.value })} placeholder="E-mail" />
              <input type="password" value={register.password} onChange={e => setRegister({ ...register, password: e.target.value })} placeholder="Senha" />
              <button type="submit">Cadastrar</button>
            </form>
          </div>
          {error && <div className="error-box">{error}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand small"><img src={LOGO_URL} alt="Logo" /><div><h2>Álbum Virtual Familiar</h2><p>{user.role === 'admin' ? 'Administrador' : 'Usuário'}</p></div></div>
        <div className="top-actions">
          <button className="ghost"><Bell size={16} /> {notifications.length}</button>
          <button className="ghost" onClick={loadAll}>Atualizar</button>
          <button className="ghost" onClick={logout}><LogOut size={16} /> Sair</button>
        </div>
      </header>

      <main className="layout">
        <aside className="sidebar">
          <button className={tab==='albums'?'active':''} onClick={() => setTab('albums')}><Image size={16} /> Álbuns</button>
          <button className={tab==='themes'?'active':''} onClick={() => setTab('themes')}><Search size={16} /> Temas</button>
          <button className={tab==='timeline'?'active':''} onClick={() => setTab('timeline')}><Clock size={16} /> Memórias</button>
          <button className={tab==='notifications'?'active':''} onClick={() => setTab('notifications')}><Bell size={16} /> Notificações</button>
          {user.role === 'admin' && <button className={tab==='admin'?'active':''} onClick={() => setTab('admin')}><Users size={16} /> Administração</button>}
        </aside>

        <section className="content">
          <div className="stats-row">
            <Stat icon={<Image size={18} />} label="Álbuns" value={albums.length} />
            <Stat icon={<Camera size={18} />} label="Fotos" value={albums.reduce((n, a) => n + a.photos.length, 0)} />
            <Stat icon={<Search size={18} />} label="Temas" value={Object.keys(themes).length} />
          </div>

          {tab === 'albums' && (
            <div className="albums-layout">
              <div className="album-list card">
                <div className="toolbar">
                  <div className="search-box"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Pesquisar" /></div>
                  <button onClick={createAlbum}><Plus size={16} /> Criar</button>
                </div>
                {filteredAlbums.map(album => (
                  <button key={album.id} className={`album-item ${selectedAlbumId===album.id?'selected':''}`} onClick={() => setSelectedAlbumId(album.id)}>
                    <div className="album-thumb"><img src={album.photos[0]?.url || 'https://placehold.co/600x400?text=Album'} alt={album.title} /></div>
                    <div><strong>{album.title}</strong><p>{album.description}</p><span>{album.photos.length} fotos</span></div>
                  </button>
                ))}
              </div>
              <div>
                {selectedAlbum ? <AlbumViewer album={selectedAlbum} token={token} user={user} onRefresh={refreshAlbums} onUpdateAlbum={updateAlbum} onDeleteAlbum={deleteAlbum} /> : <div className="card empty">Selecione um álbum.</div>}
              </div>
            </div>
          )}

          {tab === 'themes' && <ThemesView themes={themes} />}
          {tab === 'timeline' && <TimelineView items={timeline} />}
          {tab === 'notifications' && <NotificationsView notifications={notifications} />}
          {tab === 'admin' && user.role === 'admin' && <AdminView users={users} token={token} onReload={loadAll} />}
        </section>
      </main>
    </div>
  );
}

function Feature({ icon, title, text }) { return <div className="feature">{icon}<strong>{title}</strong><p>{text}</p></div>; }
function Stat({ icon, label, value }) { return <div className="card stat">{icon}<div><small>{label}</small><strong>{value}</strong></div></div>; }

function AlbumViewer({ album, token, user, onRefresh, onUpdateAlbum, onDeleteAlbum }) {
  const [index, setIndex] = useState(0);
  const [comment, setComment] = useState('');
  const [desc, setDesc] = useState('');
  const photo = album.photos[index] || null;

  useEffect(() => { setIndex(0); }, [album.id]);

  async function uploadPhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('photo', file);
    formData.append('description', desc || file.name);
    await request(`/api/albums/${album.id}/photos`, { method: 'POST', token, formData });
    setDesc('');
    await onRefresh();
  }

  async function addComment() {
    if (!photo || !comment.trim()) return;
    await request(`/api/photos/${photo.id}/comments`, { method: 'POST', token, body: { text: comment } });
    setComment('');
    await onRefresh();
  }

  async function toggleReaction(key) {
    if (!photo) return;
    await request(`/api/photos/${photo.id}/reactions`, { method: 'POST', token, body: { emoji_key: key } });
    await onRefresh();
  }

  async function toggleFlag(field, value) {
    await request(`/api/photos/${photo.id}`, { method: 'PUT', token, body: { [field]: value, description: photo.description } });
    await onRefresh();
  }

  async function editAlbum() {
    const title = prompt('Novo título:', album.title);
    if (!title) return;
    const description = prompt('Nova descrição:', album.description) ?? album.description;
    await onUpdateAlbum(album.id, { title, description });
  }

  return (
    <div className="stack-gap">
      <div className="card">
        <div className="toolbar wrap">
          <div><h3>{album.title}</h3><p>{album.description}</p></div>
          <div className="toolbar wrap">
            <button onClick={editAlbum}><Edit3 size={16} /> Editar</button>
            <a className="button-link" href={`${API_URL}/api/albums/${album.id}/export/pdf`} target="_blank"> <Download size={16} /> PDF</a>
            <a className="button-link" href={`${API_URL}/api/albums/${album.id}/export/pptx`} target="_blank"> <Download size={16} /> PPTX</a>
            <a className="button-link" href={`${API_URL}/api/albums/${album.id}/export/html`} target="_blank"> <Download size={16} /> HTML</a>
            {user.role === 'admin' && <button className="danger" onClick={() => onDeleteAlbum(album.id)}><Trash2 size={16} /> Excluir</button>}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="upload-row">
          <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Descrição da foto" />
          <label className="upload-btn">Enviar foto<input type="file" accept="image/*" hidden onChange={uploadPhoto} /></label>
        </div>
      </div>

      {photo ? (
        <div className="viewer-grid">
          <div className="card">
            <div className="image-frame">
              <AnimatePresence mode="wait">
                <motion.img key={photo.id} src={photo.url} alt={photo.description} initial={{opacity:0,x:30}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-30}} transition={{duration:.25}} />
              </AnimatePresence>
            </div>
            <div className="toolbar wrap top-space">
              <div><strong>Página {index + 1} de {album.photos.length}</strong><p>{photo.description}</p></div>
              <div className="toolbar nav-buttons">
                <button onClick={() => setIndex(0)}><ChevronsLeft size={16} /></button>
                <button onClick={() => setIndex(i => Math.max(0, i - 1))}><ArrowLeft size={16} /></button>
                <button onClick={() => setIndex(i => Math.min(album.photos.length - 1, i + 1))}><ArrowRight size={16} /></button>
                <button onClick={() => setIndex(album.photos.length - 1)}><ChevronsRight size={16} /></button>
              </div>
            </div>
            <div className="emoji-row">
              {EMOJIS.map(({ key, label, Icon }) => {
                const active = (photo.reactions?.[user.id] || []).includes(key);
                const count = Object.values(photo.reactions || {}).filter(list => list.includes(key)).length;
                return <button key={key} className={active ? 'active-emoji' : ''} onClick={() => toggleReaction(key)}><Icon size={15} /> {label} <span>{count}</span></button>;
              })}
            </div>
          </div>
          <div className="stack-gap">
            <div className="card">
              <h4>Detalhes</h4>
              <p><b>Data:</b> {photo.photo_date}</p>
              <div className="tag-row">{(photo.tags || []).map(tag => <span key={tag}>#{tag}</span>)}</div>
              <div className="stack-gap top-space">
                <button onClick={() => toggleFlag('print_selected', !photo.print_selected)}><Printer size={16} /> {photo.print_selected ? 'Remover da impressão' : 'Selecionar para impressão'}</button>
                <button onClick={() => toggleFlag('export_selected', !photo.export_selected)}><Download size={16} /> {photo.export_selected ? 'Remover da exportação' : 'Incluir na exportação'}</button>
              </div>
            </div>
            <div className="card">
              <h4>Comentários</h4>
              <div className="comments-list">
                {(photo.comments || []).length ? photo.comments.map(c => <div key={c.id} className="comment"><strong>{c.author}</strong><p>{c.text}</p></div>) : <p>Nenhum comentário.</p>}
              </div>
              <div className="comment-form"><input value={comment} onChange={e => setComment(e.target.value)} placeholder="Escreva um comentário" /><button onClick={addComment}>Enviar</button></div>
            </div>
          </div>
        </div>
      ) : <div className="card empty">Este álbum ainda não possui fotos.</div>}
    </div>
  );
}

function ThemesView({ themes }) {
  const entries = Object.entries(themes).sort((a,b) => b[1].length - a[1].length);
  return <div className="grid three">{entries.map(([theme, photos]) => <div className="card" key={theme}><h4>{theme}</h4><p>{photos.length} fotos</p>{photos.slice(0,3).map(p => <div className="mini-photo" key={p.id}><img src={p.url} /><div><strong>{p.albumTitle}</strong><p>{p.description}</p></div></div>)}</div>)}</div>;
}

function TimelineView({ items }) {
  return <div className="grid two">{items.map((item, idx) => <div className="card" key={idx}><img className="timeline-image" src={item.url} /><small>{item.photo_date}</small><h4>{item.albumTitle}</h4><p>{item.description}</p></div>)}</div>;
}

function NotificationsView({ notifications }) {
  return <div className="stack-gap">{notifications.map(n => <div className="card" key={n.id}><strong>{n.message}</strong><p>{n.date}</p></div>)}</div>;
}

function AdminView({ users, token, onReload }) {
  async function deleteUser(id) {
    if (!confirm('Excluir usuário?')) return;
    await request(`/api/users/${id}`, { method: 'DELETE', token });
    await onReload();
  }
  return <div className="grid two">{users.map(user => <div className="card" key={user.id}><h4>{user.name}</h4><p>@{user.username}</p><p>{user.email}</p><p>{user.role}</p>{user.role !== 'admin' && <button className="danger" onClick={() => deleteUser(user.id)}><Trash2 size={16} /> Excluir</button>}</div>)}</div>;
}
