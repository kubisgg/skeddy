# Skeddy

Projekt zespołowy realizowany na studiach w ramach przedmiotu *Studium przypadku - programowanie w grupie programistycznej*.

Zakres, funkcje oraz zespół wymienione w [karcie projektu](docs/project-charter.md).

## Uruchomienie lokalne

Wymagany Node.js 24 i pnpm.

```sh
pnpm install
cp .env.example .env
```

W `.env` wpisz `BETTER_AUTH_SECRET`, np. wynik `openssl rand -base64 32`. `BETTER_AUTH_URL` zostaw puste w dev.

```sh
pnpm db:reset   # tworzy bazę data/skeddy.sqlite i konta testowe
pnpm dev
```

Panel jest pod `/panel`, logowanie pod `/login`. Loginy i hasło kont testowych wypisuje `pnpm db:reset` (są też w `scripts/reset-db.ts`).

## Baza danych

Schemat jest w `server/database/schema.ts`. Do pierwszego wdrożenia trzymamy jedną migrację, generowaną od zera:

| Komenda | Co robi |
| --- | --- |
| `pnpm db:generate` | Po zmianie schematu: generuje od nowa `server/database/migrations` i resetuje lokalną bazę |
| `pnpm db:reset` | Usuwa lokalną bazę, tworzy ją z migracji i dodaje konta testowe |
| `pnpm admin:create` | Dodaje konto administratora (pyta o dane, hasło min. 8 znaków) |

Po pobraniu zmian w schemacie od innej osoby odpal `pnpm db:reset`. Serwer sam o to poprosi, jeśli lokalna baza jest starsza od migracji. Po `pnpm db:reset` zrestartuj działający `pnpm dev`.
