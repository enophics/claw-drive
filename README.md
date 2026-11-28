# Claw Drive

This monorepo contains the public `claw-drive` package and its private Claw UI catalog.

- [`packages/drive`](packages/drive): drive isolated Claw instances and simulated LLMs.
- [`apps/catalog`](apps/catalog): capture and browse deterministic Claw UI flows.

```bash
bun install
bun run check
bun run test
bun run catalog
```

See [`packages/drive/README.md`](packages/drive/README.md) for package usage.
