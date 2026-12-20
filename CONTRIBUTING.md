# Contributing to Turtle

Thanks for helping. Turtle is a small project, so the process is light: open an issue for anything bigger than a bug fix, then send a pull request.

## Development setup

Follow [Setup](README.md#setup) in the README: install uv, Node 20+ and one agent CLI, then:

```bash
uv sync
(cd web && npm install)
./scripts/download_models.sh
```

Run the API and the web app in two terminals:

```bash
uv run turtle
```

```bash
npm --prefix web run dev
```

The web app hot-reloads. The API does not: restart `uv run turtle` after changing Python code.

No environment variables are needed. `web/.env.example` lists the one optional override.

## Before you open a pull request

Run these and make sure they pass:

```bash
cd web && npx tsc --noEmit && npx eslint src
```

```bash
uv run python scripts/speech_selftest.py     # if you touched stt.py, tts.py, vad.py or speech.py
```

There is no automated test suite yet. Describe how you checked your change in the pull request, for example "ran a full manager interview with Codex". Add screenshots for UI changes.

## Where things live

See [Project layout](README.md#project-layout) for the full tree. The main pieces:

- `src/turtle_app/app.py`: REST API, the interview WebSocket and turn-taking.
- `src/turtle_app/agents.py`: one adapter per agent CLI.
- `src/turtle_app/interviewer.py` and `feedback.py`: the prompts.
- `web/src/app/`: pages. `web/src/components/`: UI pieces. `web/src/lib/api.ts`: the typed API client.

### Adding an interview round

1. `src/turtle_app/interviewer.py`: add the round's prompt to `ROUND_PROMPTS`.
2. `src/turtle_app/feedback.py`: add its scoring competencies to `COMPETENCIES`.
3. `src/turtle_app/app.py`: add the round id to `ROUNDS`.
4. `web/src/lib/api.ts`: set `available: true` on the round in `ROUNDS`.
5. Add any round-specific panes to the interview room in `web/src/app/interview/[id]/page.tsx`.

### Adding an agent CLI

1. `src/turtle_app/settings.py`: add the name to `AgentName`.
2. `src/turtle_app/agents.py`: add it to `BINARIES` and `LOGIN_HINT`, write an adapter like `_codex`, and route to it in `ask()`. Run the CLI headless, with tools off, and stateless (the full transcript is sent every turn).
3. `web/src/lib/api.ts`: add it to `AgentName` and `AGENT_LABEL`.
4. `web/src/app/(app)/settings/page.tsx`: add its install command.
5. Add it to the agent tables in the README.

## Rules worth keeping

- **Local first.** Speech stays on the machine. Don't add a required cloud service or API key. Optional remote providers are fine if local stays the default.
- **Privacy.** Resume text must go through `privacy.redact()` before it reaches an agent. Agent output shown in the app must go through `redact_obj()`. Never display or log contact details, and never save audio.
- **API safety.** The server binds to `127.0.0.1`. Keep the origin check, and the `x-turtle` header on non-GET requests (`request()` in `api.ts` adds it).
- **Latency.** Every interviewer turn waits on the speech pipeline. The API logs a `turn timing:` line per turn: compare it before and after changes to `app.py` or the speech modules.
- **UI.** Follow the existing design tokens in `web/src/app/globals.css`. shadcn components here use Base UI: use the `render` prop, not `asChild`. Use sentence case, and respect reduced motion.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`.
- Keep a pull request to one change, and update the README if setup or behavior changes.
- Never commit `data/`, `models/`, `.env.local` or any API key.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
