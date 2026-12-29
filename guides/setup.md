# Local setup

[Back to the project](../README.md)

## Docker development

Install Docker with Compose. Copy `.env.example` to `.env` if no local configuration exists. Set a unique database password and a session secret of at least 32 characters. Keep `.env` out of version control.

```bash
cp -n .env.example .env
```

Generate a session secret and place it in `.env`.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Build and start the services.

```bash
docker compose up --build -d
docker compose ps
```

The development backend runs migrations and checks whether an empty database needs sample data during startup.

The frontend is at [localhost:5173](http://localhost:5173), the API at [localhost:3000/api](http://localhost:3000/api), and the development API reference at [localhost:3000/docs](http://localhost:3000/docs). The development Compose file also provides pgAdmin on port 5050 by default.

```bash
docker compose logs -f backend
docker compose down
```

The development Compose configuration stores PostgreSQL data in `docker/postgres-data`. Back up any data you need before changing that directory.

## Node.js development

Use Node.js 22.12 or later, npm and a local PostgreSQL 14 or later instance. Configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `SESSION_SECRET` and `CORS_ORIGIN` in the root `.env`. Set `VITE_API_URL` to the local API URL and `VITE_BACKEND_URL` to its origin.

Create a new database with your PostgreSQL tools, then install dependencies and initialise that database.

```bash
npm --prefix backend ci
npm --prefix frontend install
npm --prefix backend run db:setup
```

Start the API and frontend in separate terminals.

```bash
npm --prefix backend run dev
```

```bash
npm --prefix frontend run dev
```

## Troubleshooting

- **Database connection:** Check the database name, host, port and credentials. In Compose, inspect the PostgreSQL service health with `docker compose ps`.
- **Session startup:** Check that `SESSION_SECRET` has at least 32 characters and that the backend receives it.
- **Port conflict:** Change the relevant port in `.env` and update the frontend URL and CORS origin to match.
- **Missing uploads:** Create `backend/public/uploads/profiles` and `backend/public/uploads/performances` for a direct Node.js setup.

For production configuration and MFA recovery, see the [deployment guide](../docker/README.md).
