# Development guide

[Back to the project](../README.md)

## Source map

| Location | Responsibility |
| --- | --- |
| `backend/src/routes/` | API routes and request handling |
| `backend/src/controllers/` and `services/` | Booking and application logic |
| `backend/src/models/` | Sequelize models |
| `backend/src/db/migrations/` and `seeders/` | Database schema and sample data |
| `frontend/src/pages/` and `components/` | Application screens and reusable UI |
| `frontend/src/services/` | API integration |
| `e2e-role-tests/` | Role workflows and testing guides |

## Commands

Run from the repository root after following the [setup guide](setup.md).

```bash
npm --prefix backend test
npm --prefix backend run lint
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

For a disposable development database, `npm --prefix backend run db:migrate` applies migrations and `npm --prefix backend run db:seed:all` runs the seeders. Database reset commands can remove data. Check the configured target before using them.

The [role testing guide](../e2e-role-tests/README.md) explains the MCP based workflows and their environment requirements. The [backend guide](../backend/README.md) covers mock data settings and API details.

## Deployment checks

Review the [deployment guide](../docker/README.md) for production environment variables, proxy configuration, migrations, admin MFA and recovery.
