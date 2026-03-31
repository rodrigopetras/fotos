import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import PDFDocument from 'pdfkit';
import PptxGenJS from 'pptxgenjs';
import { initDb, query } from './db.js';

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'troque_essa_chave';
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map(v => v.trim()).filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origem não permitida pelo CORS'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '20mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Apenas imagens são permitidas'));
  },
});

function signToken(user) {
  return jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Token ausente' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido' });
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Acesso restrito ao administrador' });
  next();
}

function parseTags(text) {
  const words = (text || '')
    .replace(/[.,;:!?()[\]{}]/g, ' ')
    .split(/\s+/)
    .map(s => s.trim())
    .filter(Boolean)
    .filter(s => s.length > 2);
  return [...new Set(words)];
}

async function getUserById(id) {
  const result = await query('SELECT id, username, name, email, role, verified, created_at FROM users WHERE id = $1', [id]);
  return result.rows[0] || null;
}

async function hydrateAlbum(album) {
  const photosRes = await query('SELECT * FROM photos WHERE album_id = $1 ORDER BY id ASC', [album.id]);
  const photos = [];

  for (const photo of photosRes.rows) {
    const commentsRes = await query(
      `SELECT c.id, c.text, c.created_at, u.name as author
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.photo_id = $1
       ORDER BY c.id ASC`,
      [photo.id]
    );
    const reactionsRes = await query('SELECT user_id, emoji_key FROM reactions WHERE photo_id = $1', [photo.id]);
    const reactionMap = {};
    for (const r of reactionsRes.rows) {
      reactionMap[r.user_id] ||= [];
      reactionMap[r.user_id].push(r.emoji_key);
    }
    photos.push({
      ...photo,
      tags: Array.isArray(photo.tags) ? photo.tags : [],
      print_selected: Boolean(photo.print_selected),
      export_selected: Boolean(photo.export_selected),
      comments: commentsRes.rows,
      reactions: reactionMap,
    });
  }

  return { ...album, photos };
}

function buildDataUrl(file) {
  return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
}

function dataUrlToBuffer(dataUrl) {
  if (!dataUrl?.startsWith('data:')) return null;
  const base64 = dataUrl.split(',')[1];
  if (!base64) return null;
  return Buffer.from(base64, 'base64');
}

app.get('/api/health', async (_, res) => {
  const dbOk = await query('SELECT NOW()');
  res.json({ ok: true, db: dbOk.rows[0].now });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, username, email, password } = req.body;
    if (!name || !username || !email || !password) return res.status(400).json({ error: 'Preencha todos os campos' });
    const exists = await query('SELECT id FROM users WHERE username = $1 OR email = $2', [username, email]);
    if (exists.rows[0]) return res.status(400).json({ error: 'Usuário ou e-mail já cadastrado' });

    const hash = bcrypt.hashSync(password, 10);
    const created = await query(
      `INSERT INTO users (username, name, email, password_hash, role, verified)
       VALUES ($1,$2,$3,$4,$5,TRUE)
       RETURNING id`,
      [username, name, email, hash, 'user']
    );
    const user = await getUserById(created.rows[0].id);
    const token = signToken(user);
    res.json({ token, user, message: 'Cadastro confirmado com sucesso' });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao cadastrar usuário' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const found = await query('SELECT * FROM users WHERE username = $1', [username]);
    const user = found.rows[0];
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(400).json({ error: 'Credenciais inválidas' });
    }
    const safeUser = await getUserById(user.id);
    const token = signToken(safeUser);
    res.json({ token, user: safeUser });
  } catch {
    res.status(500).json({ error: 'Erro ao fazer login' });
  }
});

app.get('/api/auth/me', auth, async (req, res) => {
  const user = await getUserById(req.user.id);
  res.json({ user });
});

app.get('/api/users', auth, adminOnly, async (_, res) => {
  const users = await query('SELECT id, username, name, email, role, verified, created_at FROM users ORDER BY id DESC');
  res.json(users.rows);
});

app.delete('/api/users/:id', auth, adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  const found = await query('SELECT * FROM users WHERE id = $1', [id]);
  const user = found.rows[0];
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });
  if (user.role === 'admin') return res.status(400).json({ error: 'Não é permitido excluir o admin' });
  await query('DELETE FROM users WHERE id = $1', [id]);
  res.json({ ok: true });
});

app.get('/api/albums', auth, async (req, res) => {
  const result = req.user.role === 'admin'
    ? await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id ORDER BY a.id DESC`)
    : await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id WHERE a.owner_id = $1 ORDER BY a.id DESC`, [req.user.id]);

  const albums = [];
  for (const album of result.rows) albums.push(await hydrateAlbum(album));
  res.json(albums);
});

app.post('/api/albums', auth, async (req, res) => {
  const { title, description } = req.body;
  if (!title) return res.status(400).json({ error: 'Título é obrigatório' });
  const created = await query(
    `INSERT INTO albums (owner_id, title, description) VALUES ($1,$2,$3) RETURNING id`,
    [req.user.id, title, description || '']
  );
  const albumRes = await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id WHERE a.id = $1`, [created.rows[0].id]);
  res.json(await hydrateAlbum(albumRes.rows[0]));
});

app.put('/api/albums/:id', auth, async (req, res) => {
  const id = Number(req.params.id);
  const found = await query('SELECT * FROM albums WHERE id = $1', [id]);
  const album = found.rows[0];
  if (!album) return res.status(404).json({ error: 'Álbum não encontrado' });
  if (req.user.role !== 'admin' && album.owner_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });
  const { title, description } = req.body;
  await query('UPDATE albums SET title = $1, description = $2 WHERE id = $3', [title || album.title, description ?? album.description, id]);
  const updatedRes = await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id WHERE a.id = $1`, [id]);
  res.json(await hydrateAlbum(updatedRes.rows[0]));
});

app.delete('/api/albums/:id', auth, adminOnly, async (req, res) => {
  await query('DELETE FROM albums WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

app.post('/api/albums/:id/photos', auth, upload.single('photo'), async (req, res) => {
  const albumId = Number(req.params.id);
  const found = await query('SELECT * FROM albums WHERE id = $1', [albumId]);
  const album = found.rows[0];
  if (!album) return res.status(404).json({ error: 'Álbum não encontrado' });
  if (req.user.role !== 'admin' && album.owner_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });
  if (!req.file) return res.status(400).json({ error: 'Arquivo ausente' });

  const description = req.body.description || req.file.originalname;
  const tags = parseTags(description);
  const url = buildDataUrl(req.file);
  const inserted = await query(
    `INSERT INTO photos (album_id, url, original_name, description, tags, photo_date, print_selected, export_selected)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,FALSE,TRUE)
     RETURNING *`,
    [albumId, url, req.file.originalname, description, JSON.stringify(tags), new Date().toISOString().slice(0, 10)]
  );
  const photo = inserted.rows[0];
  res.json({ ...photo, tags, comments: [], reactions: {}, print_selected: false, export_selected: true });
});

app.put('/api/photos/:id', auth, async (req, res) => {
  const id = Number(req.params.id);
  const found = await query(`SELECT p.*, a.owner_id FROM photos p JOIN albums a ON a.id = p.album_id WHERE p.id = $1`, [id]);
  const photo = found.rows[0];
  if (!photo) return res.status(404).json({ error: 'Foto não encontrada' });
  if (req.user.role !== 'admin' && photo.owner_id !== req.user.id) return res.status(403).json({ error: 'Sem permissão' });

  const description = req.body.description ?? photo.description;
  const tags = parseTags(description);
  const printSelected = req.body.print_selected === undefined ? photo.print_selected : Boolean(req.body.print_selected);
  const exportSelected = req.body.export_selected === undefined ? photo.export_selected : Boolean(req.body.export_selected);
  const updated = await query(
    `UPDATE photos SET description = $1, tags = $2::jsonb, print_selected = $3, export_selected = $4 WHERE id = $5 RETURNING *`,
    [description, JSON.stringify(tags), printSelected, exportSelected, id]
  );
  res.json({ ...updated.rows[0], tags, print_selected: Boolean(updated.rows[0].print_selected), export_selected: Boolean(updated.rows[0].export_selected) });
});

app.post('/api/photos/:id/comments', auth, async (req, res) => {
  const photoId = Number(req.params.id);
  const { text } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'Comentário vazio' });
  const inserted = await query(`INSERT INTO comments (photo_id, user_id, text) VALUES ($1,$2,$3) RETURNING id`, [photoId, req.user.id, text.trim()]);
  const comment = await query(
    `SELECT c.id, c.text, c.created_at, u.name as author
     FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = $1`,
    [inserted.rows[0].id]
  );
  res.json(comment.rows[0]);
});

app.post('/api/photos/:id/reactions', auth, async (req, res) => {
  const photoId = Number(req.params.id);
  const { emoji_key } = req.body;
  if (!emoji_key) return res.status(400).json({ error: 'Emoji obrigatório' });
  const existing = await query('SELECT id FROM reactions WHERE photo_id = $1 AND user_id = $2 AND emoji_key = $3', [photoId, req.user.id, emoji_key]);
  if (existing.rows[0]) await query('DELETE FROM reactions WHERE id = $1', [existing.rows[0].id]);
  else await query('INSERT INTO reactions (photo_id, user_id, emoji_key) VALUES ($1,$2,$3)', [photoId, req.user.id, emoji_key]);
  const reactions = await query('SELECT user_id, emoji_key FROM reactions WHERE photo_id = $1', [photoId]);
  const map = {};
  for (const r of reactions.rows) {
    map[r.user_id] ||= [];
    map[r.user_id].push(r.emoji_key);
  }
  res.json(map);
});

app.get('/api/albums/:id/export/json', auth, async (req, res) => {
  const albumRes = await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id WHERE a.id = $1`, [Number(req.params.id)]);
  if (!albumRes.rows[0]) return res.status(404).json({ error: 'Álbum não encontrado' });
  res.json(await hydrateAlbum(albumRes.rows[0]));
});

app.get('/api/albums/:id/export/html', auth, async (req, res) => {
  const albumRes = await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id WHERE a.id = $1`, [Number(req.params.id)]);
  if (!albumRes.rows[0]) return res.status(404).json({ error: 'Álbum não encontrado' });
  const hydrated = await hydrateAlbum(albumRes.rows[0]);
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${hydrated.title}</title><style>body{font-family:Arial;padding:32px;background:#f5f5f5}.card{background:#fff;border-radius:16px;padding:20px;margin-bottom:24px;box-shadow:0 8px 24px rgba(0,0,0,.08)}img{max-width:100%;border-radius:12px}</style></head><body><h1>${hydrated.title}</h1><p>${hydrated.description}</p>${hydrated.photos.filter(p=>p.export_selected).map((p,i)=>`<div class="card"><h3>Foto ${i+1}</h3><img src="${p.url}"/><p>${p.description}</p><p><b>Temas:</b> ${(p.tags||[]).join(', ')}</p></div>`).join('')}</body></html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

app.get('/api/albums/:id/export/pdf', auth, async (req, res) => {
  const albumRes = await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id WHERE a.id = $1`, [Number(req.params.id)]);
  if (!albumRes.rows[0]) return res.status(404).json({ error: 'Álbum não encontrado' });
  const hydrated = await hydrateAlbum(albumRes.rows[0]);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="album-${hydrated.id}.pdf"`);

  const doc = new PDFDocument({ margin: 40 });
  doc.pipe(res);
  doc.fontSize(22).text(hydrated.title);
  doc.moveDown().fontSize(12).text(hydrated.description || '');

  hydrated.photos.filter(p => p.export_selected).forEach((photo, idx) => {
    doc.addPage();
    doc.fontSize(18).text(`Foto ${idx + 1}`);
    doc.moveDown().fontSize(12).text(photo.description || '');
    doc.moveDown().text(`Temas: ${(photo.tags || []).join(', ')}`);
    doc.moveDown().text(`Data: ${photo.photo_date}`);
    const imageBuffer = dataUrlToBuffer(photo.url);
    if (imageBuffer) {
      try {
        doc.moveDown();
        doc.image(imageBuffer, { fit: [500, 350], align: 'center' });
      } catch {}
    } else if (photo.url?.startsWith('http')) {
      doc.moveDown().fillColor('blue').text(photo.url, { link: photo.url, underline: true });
      doc.fillColor('black');
    }
  });

  doc.end();
});

app.get('/api/albums/:id/export/pptx', auth, async (req, res) => {
  const albumRes = await query(`SELECT a.*, u.name as owner_name FROM albums a JOIN users u ON u.id = a.owner_id WHERE a.id = $1`, [Number(req.params.id)]);
  if (!albumRes.rows[0]) return res.status(404).json({ error: 'Álbum não encontrado' });
  const hydrated = await hydrateAlbum(albumRes.rows[0]);
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';

  hydrated.photos.filter(p => p.export_selected).forEach((photo, idx) => {
    const slide = pptx.addSlide();
    slide.addText(`${hydrated.title} - Foto ${idx + 1}`, { x: 0.4, y: 0.2, w: 12, h: 0.5, fontSize: 22, bold: true });
    slide.addText(photo.description || '', { x: 0.4, y: 0.8, w: 12, h: 0.5, fontSize: 12 });
    if (photo.url?.startsWith('data:image/')) {
      slide.addImage({ data: photo.url, x: 0.6, y: 1.4, w: 11, h: 5.2 });
    } else if (photo.url?.startsWith('http')) {
      slide.addText(photo.url, { x: 0.4, y: 1.4, w: 12, h: 0.4, fontSize: 10, color: '0563C1', hyperlink: { url: photo.url } });
    }
    slide.addText(`Temas: ${(photo.tags || []).join(', ')}`, { x: 0.4, y: 6.8, w: 12, h: 0.4, fontSize: 10 });
  });

  const buffer = await pptx.write({ outputType: 'nodebuffer' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  res.setHeader('Content-Disposition', `attachment; filename="album-${hydrated.id}.pptx"`);
  res.send(buffer);
});

const start = async () => {
  await initDb();
  app.listen(PORT, () => {
    console.log(`Backend rodando na porta ${PORT}`);
  });
};

start().catch((error) => {
  console.error('Erro ao iniciar servidor:', error);
  process.exit(1);
});
