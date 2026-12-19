# Instructions for Claude

Read `spec/METHODS.md` and `spec/ARCHITECTURE.md` before writing code. They are the source of truth.

- Do not change the method to get a stronger or cleaner result. If the method looks wrong, say so, and wait for a decision. Log every accepted change in the change log in `spec/METHODS.md`.
- Never invent results. Synthetic data is for tests only, and must never be written to `docs/data/results.json`.
- All settings live in `config.toml`. Do not hard-code dates, symbols or thresholds.
- All times are UTC unless a variable name says otherwise.
- Never commit anything in `data/`.
- Run `python -m pytest` before saying that a step is done.
- Prefer short, plain functions over classes and frameworks. One person has to understand and explain this code.
