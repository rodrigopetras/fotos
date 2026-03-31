import 'dotenv/config';
import pkg from 'pg';
import bcrypt from 'bcryptjs';

const { Pool } = pkg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('render.com') || process.env.DATABASE_URL?.includes('railway.app')
    ? { rejectUnauthorized: false }
    : false,
});

export async function query(text, params = []) {
  const result = await pool.query(text, params);
  return result;
}

export async function initDb() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      verified BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS albums (
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS photos (
      id SERIAL PRIMARY KEY,
      album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      original_name TEXT,
      description TEXT DEFAULT '',
      tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      photo_date DATE NOT NULL DEFAULT CURRENT_DATE,
      print_selected BOOLEAN NOT NULL DEFAULT FALSE,
      export_selected BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS reactions (
      id SERIAL PRIMARY KEY,
      photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji_key TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(photo_id, user_id, emoji_key)
    );
  `);

  const countRes = await query('SELECT COUNT(*)::int AS count FROM users');
  if (countRes.rows[0].count === 0) {
    const familiaHash = bcrypt.hashSync('familia', 10);
    const adminHash = bcrypt.hashSync('Ale@2020$$', 10);

    const familia = await query(
      `INSERT INTO users (username, name, email, password_hash, role, verified)
       VALUES ($1,$2,$3,$4,$5,TRUE)
       RETURNING id`,
      ['familia', 'Família', 'familia@example.com', familiaHash, 'user']
    );

    await query(
      `INSERT INTO users (username, name, email, password_hash, role, verified)
       VALUES ($1,$2,$3,$4,$5,TRUE)`,
      ['admin', 'Administrador', 'admin@example.com', adminHash, 'admin']
    );

    const album = await query(
      `INSERT INTO albums (owner_id, title, description)
       VALUES ($1,$2,$3)
       RETURNING id`,
      [familia.rows[0].id, 'Viagem em Família', 'Momentos especiais da viagem.']
    );

    await query(
      `INSERT INTO photos (album_id, url, original_name, description, tags, photo_date, print_selected, export_selected)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)`,
      [
        album.rows[0].id,
        'https://images.unsplash.com/photo-1511895426328-dc8714191300?q=80&w=1400&auto=format&fit=crop',
        'demo-1.jpg',
        'Israel com a família no jardim durante a tarde',
        JSON.stringify(['Israel', 'família', 'jardim', 'tarde']),
        '2025-03-11',
        false,
        true,
      ]
    );
  }
}
