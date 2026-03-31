# Álbum Virtual Familiar - GitHub + Vercel + Render + PostgreSQL

Projeto preparado para subir rápido em produção com:
- **Frontend** em React + Vite para **Vercel**
- **Backend** em Node.js + Express para **Render**
- **Banco** PostgreSQL no **Render**
- Login JWT
- Cadastro de usuário
- Área admin
- Álbuns, fotos, comentários, reações, timeline e exportação

## Observação importante
Para evitar depender de S3 ou Cloudinary agora, os uploads de fotos são armazenados como **data URL no PostgreSQL**. Isso acelera o deploy e funciona bem para MVP, mas não é o modelo ideal para grande escala.

## Credenciais padrão
- Usuário: `familia` / `familia`
- Admin: `admin` / `Ale@2020$$`

## Estrutura
- `frontend/` app React para Vercel
- `backend/` API Express para Render
- `render.yaml` blueprint para criar backend + banco no Render
- `.gitignore` pronto para GitHub

## Rodar localmente
### Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

### Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Variáveis de ambiente
### Backend
Arquivo: `backend/.env`
```env
PORT=4000
JWT_SECRET=troque_por_uma_chave_forte
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/album_virtual
FRONTEND_URL=http://localhost:5173,https://seu-front.vercel.app
```

### Frontend
Arquivo: `frontend/.env`
```env
VITE_API_URL=http://localhost:4000
```

## Subir para o GitHub
1. Crie um repositório vazio no GitHub.
2. Extraia este projeto.
3. No terminal, dentro da pasta do projeto:
```bash
git init
git add .
git commit -m "Primeira versão do album virtual"
git branch -M main
git remote add origin SEU_REPOSITORIO_GITHUB
git push -u origin main
```

## Deploy do backend no Render
### Opção mais rápida
1. No Render, escolha **New + Blueprint**.
2. Conecte seu repositório GitHub.
3. O Render vai ler o arquivo `render.yaml`.
4. Ele criará:
   - 1 Web Service Node.js
   - 1 banco PostgreSQL
5. Depois do deploy, copie a URL pública do backend.

### Ajuste importante no Render
No serviço web, defina `FRONTEND_URL` com a URL final do Vercel.
Exemplo:
```env
https://album-virtual-familiar.vercel.app
```

## Deploy do frontend no Vercel
1. No Vercel, clique em **Add New Project**.
2. Importe o mesmo repositório GitHub.
3. Em **Root Directory**, selecione `frontend`.
4. Em **Environment Variables**, adicione:
```env
VITE_API_URL=https://SEU_BACKEND_NO_RENDER.onrender.com
```
5. Faça o deploy.

## Ordem recomendada
1. Suba o projeto no GitHub
2. Faça o deploy do backend no Render
3. Pegue a URL pública do backend
4. Faça o deploy do frontend no Vercel com `VITE_API_URL`
5. Atualize `FRONTEND_URL` no Render com a URL do Vercel

## Endpoints principais
- `POST /api/auth/login`
- `POST /api/auth/register`
- `GET /api/auth/me`
- `GET /api/albums`
- `POST /api/albums`
- `PUT /api/albums/:id`
- `DELETE /api/albums/:id` (admin)
- `POST /api/albums/:id/photos`
- `PUT /api/photos/:id`
- `POST /api/photos/:id/comments`
- `POST /api/photos/:id/reactions`
- `GET /api/albums/:id/export/json`
- `GET /api/albums/:id/export/html`
- `GET /api/albums/:id/export/pdf`
- `GET /api/albums/:id/export/pptx`

## Próxima evolução ideal
Depois de subir esta versão, o próximo upgrade recomendado é trocar o armazenamento de fotos do banco para **Cloudinary ou S3**.
