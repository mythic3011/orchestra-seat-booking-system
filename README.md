# Orchestra Seat Booking System

A full stack booking application for orchestral performances. Customers browse performances, select seats and ticket types, and review a booking. Administrators manage performances, venues, bookings and users.

## See the booking flow

[![Seat selection in the booking flow](docs/demo/seat-selection.png)](docs/demo/booking-flow.mp4)

[Watch the booking demo (MP4)](docs/demo/booking-flow.mp4) · [English captions (VTT)](docs/demo/booking-flow.vtt)

| Performance catalog | Ticket types | Pending booking |
| --- | --- | --- |
| [![Performance catalog](docs/demo/performances.png)](docs/demo/performances.png) | [![Ticket types](docs/demo/ticket-types.png)](docs/demo/ticket-types.png) | [![Pending booking](docs/demo/pending-booking.png)](docs/demo/pending-booking.png) |

The recording uses local sample data. It ends with a pending booking and does not collect payment.

## Start locally

Install Docker with Compose, then run these commands from the repository root.

```bash
cp -n .env.example .env
```

Edit `.env` to set a strong `SESSION_SECRET` and local database credentials. The session secret must contain at least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

```bash
docker compose up --build -d
```

On first development startup, the backend runs migrations and seeds an empty database. Check the backend logs if startup fails.

Open the [frontend](http://localhost:5173) or the [development API reference](http://localhost:3000/docs). Stop the services with `docker compose down`.

## Find your way

| Guide | Use it for |
| --- | --- |
| [Setup](guides/setup.md) | Docker, local Node.js development and troubleshooting |
| [Booking workflows](guides/booking-workflows.md) | Seat selection, pending bookings and admin review |
| [Development](guides/development.md) | Source layout, commands and test entry points |
| [Deployment and recovery](docker/README.md) | Production configuration and admin MFA recovery |
| [Backend guide](backend/README.md) | API setup and sample data configuration |

## Project layout

- `backend/` contains the Express API, Sequelize models and PostgreSQL migrations.
- `frontend/` contains the Vite application and booking interfaces.
- `e2e-role-tests/` contains role based testing tools and guides.
- `docker/` and the Compose files describe local and production services.

The development seed accounts are for local use. Review the [deployment guide](docker/README.md) before exposing an instance.
