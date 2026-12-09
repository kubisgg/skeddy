# Skeddy

Projekt zespołowy realizowany na studiach w ramach przedmiotu *Studium przypadku - programowanie w grupie programistycznej*.

Zakres, funkcje oraz zespół wymienione w [karcie projektu](docs/project-charter.md).

## Uruchomienie lokalne

Wymagany Node.js 24 i pnpm.

```sh
pnpm install
cp .env.example .env
```

W `.env` wpisz `BETTER_AUTH_SECRET`, np. wynik `openssl rand -base64 32`. `BETTER_AUTH_URL` zostaw puste w dev; przy uruchamianiu zbudowanego serwera (`pnpm build`) jest wymagane i musi zawierać publiczny origin aplikacji z protokołem (`https://...` lub `http://...`). `TRUSTED_IP_HEADER` ustaw za reverse proxy, które nadpisuje ten jeden nagłówek pojedynczym adresem klienta (np. `cf-connecting-ip`, `x-real-ip` albo `x-forwarded-for`, jeśli proxy go nadpisuje, a nie dopisuje do listy); bez tej zmiennej serwer bierze adres z bezpośredniego połączenia TCP (za proxy będzie to adres samego proxy, więc wszyscy użytkownicy dzielą wtedy jeden limit) i ignoruje nagłówki z IP od klienta.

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

## Testy

| Komenda | Co robi |
| --- | --- |
| `pnpm test` | Testy jednostkowe (`test/unit`, Node) i komponentów (`test/nuxt`, środowisko Nuxt) |
| `pnpm test:coverage` | To samo z pokryciem kodu z `app/`, `server/` i `shared/`; pliki `.ts` muszą mieć 100% pokrycia, komponenty `.vue` są tylko w raporcie |
| `pnpm test:e2e` | Buduje aplikację i uruchamia testy Playwright (`test/e2e`) w Chromium, Firefoksie i WebKicie |
| `pnpm typecheck` | Sprawdza typy w aplikacji, testach i skryptach |
| `pnpm lint` | ESLint z konfiguracją Nuxta; `pnpm lint --fix` poprawia styl |
| `pnpm knip` | Szuka nieużywanych plików, eksportów i zależności |

Przed pierwszym `pnpm test:e2e` zainstaluj przeglądarki: `pnpm exec playwright install chromium firefox webkit`. Każde uruchomienie testów E2E ma własną bazę w katalogu tymczasowym, więc nie rusza `data/skeddy.sqlite`. Port 3210 musi być wolny.

Skrypty z `scripts/` testy uruchamiają jako osobne procesy, tak jak `pnpm db:reset`, więc nie wchodzą do raportu pokrycia.

CI uruchamia to samo na każdym PR i po pushu do `main`. Playwright startuje tylko wtedy, gdy zmiana dotyka kodu aplikacji, testów E2E albo zależności.
