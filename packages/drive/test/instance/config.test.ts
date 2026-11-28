import { afterEach, describe, expect, test } from "vitest"
import { realpathSync } from "node:fs"
import { mkdtemp, rm, stat, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import * as Effect from "effect/Effect"
import {
  artifactDirectory,
  initializeInstance,
  prepareInstanceProject,
  realPath,
} from "../../src/instance/instance.js"

const artifacts: string[] = []

afterEach(async () => {
  await Promise.all(
    artifacts.splice(0).map((path) =>
      rm(path, { recursive: true, force: true }),
    ),
  )
})

describe("instance configuration", () => {
  test("initializes the simulation provider with the current Claw provider shape", async () => {
    const root = await initializeInstance()
    artifacts.push(root)

    expect(await Bun.file(join(root, "files", ".claw", "claw.jsonc")).json()).toMatchObject({
      model: "simulation/gpt-sim-model",
      providers: {
        simulation: {
          package: "@claw-ai/ai/providers/openai/chat",
          settings: { apiKey: "sim-key" },
        },
      },
    })
  })

  test("merges V2 CLI JSONC fixtures, replaces arrays, applies setup last, and commits normalized files", async () => {
    const root = await initializeInstance()
    artifacts.push(root)
    await Effect.runPromise(prepareInstanceProject({
      artifacts: root,
      project: {
        git: true,
        files: {
          ".claw/claw.jsonc": `{
            // fixture values are the merge base
            "nested": { "fixture": true, "winner": "fixture" },
            "items": ["fixture"],
          }`,
          ".claw/cli.json": `{
            // CLI fixtures also accept comments and trailing commas
            "$schema": "https://claw.ai/v2/cli.json",
            "theme": { "name": "tokyonight", "mode": "light" },
            "session": { "new_location": "launch" },
            "keybinds": { "app.exit": ["ctrl+c", "ctrl+d"] },
          }`,
        },
      },
      config: {
        nested: { declared: true, winner: "declared" },
        items: ["declared"],
      },
      tui: {
        theme: { name: "catppuccin" },
        session: { new_location: "inherit" },
        keybinds: { "app.exit": ["ctrl+q"] },
      },
      setup({ config, tuiConfig }) {
        return Effect.sync(() => {
          config.nested = {
            ...(config.nested as Record<string, boolean | string>),
            winner: "setup",
          }
          expect(tuiConfig.theme).toEqual({ name: "catppuccin", mode: "light" })
          expect(tuiConfig.keybinds).toEqual({ "app.exit": ["ctrl+q"] })
          tuiConfig.theme = { name: "claw", mode: "light" }
          tuiConfig.keybinds = { "app.exit": ["ctrl+x"], "session.new": "ctrl+n" }
        })
      },
    }))

    const files = join(root, "files")
    const configText = await Bun.file(
      join(files, ".claw", "claw.jsonc"),
    ).text()
    const cliText = await Bun.file(
      join(files, ".claw", "cli.json"),
    ).text()
    expect(JSON.parse(configText)).toEqual({
      nested: { fixture: true, declared: true, winner: "setup" },
      items: ["declared"],
    })
    const cli = {
      $schema: "https://claw.ai/v2/cli.json",
      theme: { name: "claw", mode: "light" },
      session: { new_location: "inherit" },
      keybinds: { "app.exit": ["ctrl+x"], "session.new": "ctrl+n" },
    }
    expect(cliText).toBe(`${JSON.stringify(cli, undefined, 2)}\n`)
    expect(await Bun.file(join(files, ".claw", "tui.jsonc")).exists()).toBe(false)
    expect(configText).not.toContain("//")
    expect(await git(files, ["status", "--porcelain"])).toBe("")
    expect(await git(files, ["show", "HEAD:.claw/cli.json"])).toBe(cliText)
  })

  test("prepares only the isolated V2 CLI configuration when no overrides are supplied", async () => {
    const root = await initializeInstance()
    artifacts.push(root)
    await Effect.runPromise(prepareInstanceProject({ artifacts: root }))

    expect(await Bun.file(join(root, "files", ".claw", "cli.json")).text()).toBe("{}\n")
    expect(await Bun.file(join(root, "files", ".claw", "tui.jsonc")).exists()).toBe(false)
    expect(await Bun.file(join(root, "home", ".config", "claw", "cli.json")).exists()).toBe(false)
  })

  test.each(["{ invalid", "null", "[]"])("rejects invalid CLI JSONC configuration: %s", async (contents) => {
    const root = await initializeInstance()
    artifacts.push(root)
    await expect(
      Effect.runPromise(prepareInstanceProject({
        artifacts: root,
        project: {
          files: { ".claw/cli.json": contents },
        },
      })),
    ).rejects.toThrow("invalid .claw/cli.json")
  })

  test("creates artifacts under a real path so Claw can abbreviate the isolated home", async () => {
    const root = await initializeInstance()
    artifacts.push(root)

    expect(realpathSync(root)).toBe(root)
  })

  test("falls back to the configured tmpdir when it does not exist yet", () => {
    const previous = process.env.TMPDIR
    const missing = join(tmpdir(), `claw-drive-missing-${crypto.randomUUID()}`)
    process.env.TMPDIR = missing
    try {
      expect(artifactDirectory()).toBe(join(resolve(missing), "claw-drive"))
    } finally {
      if (previous === undefined) delete process.env.TMPDIR
      else process.env.TMPDIR = previous
    }
  })

  test("compares artifact paths through symlinks", async () => {
    const root = await mkdtemp(join(tmpdir(), "claw-drive-realpath-"))
    artifacts.push(root)
    const link = `${root}-link`
    artifacts.push(link)
    await symlink(root, link)

    expect(realPath(join(link, "run-1"))).toBe(join(link, "run-1"))
    expect(realPath(link)).toBe(realpathSync(root))
  })

  test("names the project directory", async () => {
    const root = await initializeInstance()
    artifacts.push(root)
    await Effect.runPromise(prepareInstanceProject({
      artifacts: root,
      project: { name: "acme", files: { "README.md": "# acme\n" } },
    }))

    expect(await stat(join(root, "files")).then(() => true, () => false)).toBe(false)
    expect(await Bun.file(join(root, "acme", "README.md")).text()).toBe("# acme\n")
    expect(await Bun.file(join(root, "acme", ".claw", "claw.jsonc")).exists()).toBe(true)
  })

  test.each(["../escape", "nested/name", ".hidden", "home", "logs"])("rejects invalid project names: %s", async (name) => {
    const root = await initializeInstance()
    artifacts.push(root)
    await expect(
      Effect.runPromise(prepareInstanceProject({ artifacts: root, project: { name } })),
    ).rejects.toThrow("invalid project name")
  })

  test("does not let setup mutate declarative configuration inputs", async () => {
    const root = await initializeInstance()
    artifacts.push(root)
    const config = { nested: { value: "declared" }, items: ["declared"] }
    const tui = { keybinds: { "app.exit": "ctrl+q" } }

    await Effect.runPromise(prepareInstanceProject({
      artifacts: root,
      config,
      tui,
      setup({ config, tuiConfig }) {
        return Effect.sync(() => {
          const nested = config.nested as Record<string, string>
          const items = config.items as Array<string>
          const keybinds = tuiConfig.keybinds as Record<string, string>
          nested.value = "setup"
          items.push("setup")
          keybinds["app.exit"] = "ctrl+x"
        })
      },
    }))

    expect(config).toEqual({
      nested: { value: "declared" },
      items: ["declared"],
    })
    expect(tui).toEqual({ keybinds: { "app.exit": "ctrl+q" } })
  })

  test("interrupts setup with project preparation", async () => {
    const root = await initializeInstance()
    artifacts.push(root)
    const started = Promise.withResolvers<void>()
    let finalized = false
    const controller = new AbortController()
    const prepared = Effect.runPromise(
      prepareInstanceProject({
        artifacts: root,
        setup: () =>
          Effect.sync(() => started.resolve()).pipe(
            Effect.andThen(Effect.never),
            Effect.ensuring(Effect.sync(() => {
              finalized = true
            })),
          ),
      }),
      { signal: controller.signal },
    )

    await started.promise
    controller.abort()
    await expect(prepared).rejects.toThrow()
    expect(finalized).toBe(true)
  })
})

async function git(cwd: string, args: ReadonlyArray<string>) {
  return Bun.$`git ${args}`.cwd(cwd).text()
}
