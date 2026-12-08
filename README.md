# FAINDO

A phone-first web app for finding your things at home.

- **Places at any depth.** A house holds rooms, a room holds furniture, furniture holds drawers, shelves and boxes, as deep as you like.
- **Drawn furniture.** Wardrobes, chests of drawers and beds are drawn from the front. Open the doors and tap a drawer, shelf or box to see what is inside. You choose the colour, the handles, the number of doors and the parts.
- **Objects.** Each object has a photo, an owner (or several), tags, what it is for, a description and a history of where it has been. Lending something to someone records who has it and when it should come back.
- **Search.** It ignores accents, capitals and plurals. It looks in names, tags, descriptions, places and people. "prestado" and "con retraso" find loaned and late items.
- **Your sites on Home.** You can pin the places you use most.
- **Editable everything.** People, places and place types (with their icons) can be edited from Settings and from every screen where they appear.
- **Themes and backups.** The theme can follow the system, or be set to light or dark. Backups can be exported and imported as a JSON file.

The interface is in Spanish.

## Stack

- Node.js 24 with no dependencies. The database is the built-in `node:sqlite`.
- Each record (a place, an object, a person, a place type, a setting) is one JSON item. Changes are sent in all-or-nothing batches.
- Photos are resized on the phone, uploaded as JPEG, checked by their bytes, and served only to their owner. Photos no record uses any more are removed after a day.
- Sign-in goes through a separate accounts service (users, sessions, sign-up). The app keeps its own login screen, and the session lives in an HttpOnly cookie.
- Static files carry a content fingerprint. A strict Content-Security-Policy applies (no inline scripts).

## Run locally

```sh
ACCOUNTS_URL=http://127.0.0.1:<accounts-port> ACCOUNTS_SERVICE_TOKEN=... COOKIE_SECURE=false npm start
```

The server listens on port 3000 unless `PORT` says otherwise. Data goes to `./data`, or to `DATA_DIR` if it is set.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Interface to listen on |
| `DATA_DIR` | `./data` | SQLite database and photos |
| `ACCOUNTS_URL` | none (required) | Where the accounts service listens |
| `ACCOUNTS_SERVICE_TOKEN` | none | Token this app presents to the accounts service |
| `COOKIE_SECURE` | `true` | Set to `false` only for plain-HTTP local testing |

## Tests

```sh
npm test
```

The tests start the server with a stand-in accounts service. They cover:

- sessions and the required app header;
- batches;
- keeping each user's data and photos apart;
- JPEG checks;
- photo clean-up;
- import;
- logout.

## Deploy

On every push to `main`, `.github/workflows/deploy.yml` runs the tests, then builds the image and pushes it to GHCR.

On the server, put `GHCR_OWNER`, `FAINDO_PORT`, `ACCOUNTS_URL` and `ACCOUNTS_SERVICE_TOKEN` in a `.env` file next to `docker-compose.yml`, then run:

```sh
docker compose pull && docker compose up -d
```

The container uses host networking so it can reach an accounts service bound to loopback. `./data` must be writable by uid 1000.

