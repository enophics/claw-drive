import { realpathSync } from "node:fs"
import { mkdir, rename, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import * as Effect from "effect/Effect"
import { createScriptFileSystem } from "../script/filesystem.js"
import {
  commitScriptProject,
  hasGitMetadata,
  initializeScriptProject,
} from "../script/project.js"
import type {
  ClawConfig,
  ClawTuiConfig,
  Project,
  Setup,
} from "../project.js"
import { defaultConfig } from "./default-config.js"

export function artifactDirectory() {
  // Claw abbreviates paths under the isolated home as `~`, which only
  // matches when the home is a real path (macOS's tmpdir is a /var symlink).
  return join(realPath(tmpdir()), "claw-drive")
}

/** Resolves symlinks when the path exists, so equal locations compare equal. */
export function realPath(path: string) {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

const defaultProjectName = "files"
const reservedProjectNames = new Set(["drive", "home", "logs", "script-runtime"])

/** The isolated project directory inside an instance's artifacts. */
export function projectDirectory(artifacts: string, name = defaultProjectName) {
  return join(resolve(artifacts), name)
}

async function nameProject(artifacts: string, name: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || reservedProjectNames.has(name))
    throw new Error(
      `invalid project name "${name}": use a single path segment other than ${[...reservedProjectNames].join(", ")}`,
    )
  if (name === defaultProjectName) return
  const from = projectDirectory(artifacts)
  const to = projectDirectory(artifacts, name)
  const exists = (path: string) => stat(path).then(() => true, () => false)
  const [source, target] = await Promise.all([exists(from), exists(to)])
  if (source && target)
    throw new Error(`project directory ${to} already exists`)
  if (source) await rename(from, to)
}

export async function initializeInstance(name?: string) {
  const ambient = await ambientConfigSource(artifactDirectory())
  if (ambient)
    throw new Error(
      `Drive's isolated project would inherit ambient Claw configuration from ${ambient}; use a neutral TMPDIR`,
    )
  const artifacts = resolve(
    join(artifactDirectory(), `run-${crypto.randomUUID()}`),
  )
  const logs = join(artifacts, "logs")
  const drive = join(artifacts, "drive")
  await Promise.all([
    mkdir(logs, { recursive: true }),
    mkdir(drive, { recursive: true }),
    mkdir(join(artifacts, "home", ".cache"), { recursive: true }),
    mkdir(join(artifacts, "home", ".config"), { recursive: true }),
    mkdir(join(artifacts, "home", ".local", "share"), { recursive: true }),
    mkdir(join(artifacts, "home", ".local", "state"), { recursive: true }),
  ])
  const files = projectDirectory(artifacts)
  await Promise.all([
    mkdir(join(files, ".git"), { recursive: true }),
    mkdir(join(files, ".claw"), { recursive: true }),
    mkdir(join(files, "src"), { recursive: true }),
  ])
  await Promise.all([
    Bun.write(join(files, ".claw", "claw.jsonc"), `${JSON.stringify(defaultConfig, undefined, 2)}\n`),
    Bun.write(
      join(files, "src", "garden.js"),
      "export function greet(name) {\n  return `Hello, ${name}.`\n}\n",
    ),
    ...(name ? [Bun.write(join(drive, "name"), `${name}\n`)] : []),
  ])
  return artifacts
}

async function ambientConfigSource(root: string) {
  const names = [".claw", ".claude", ".agents", "claw.json", "claw.jsonc"]
  let directory = dirname(root)
  while (true) {
    for (const name of names) {
      const source = join(directory, name)
      if (await stat(source).then(() => true, () => false)) return source
    }
    const parent = dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

export const prepareInstanceProject = Effect.fn("ClawInstance.prepareProject")(function* (options: {
  readonly artifacts: string
    readonly project?: Project
  readonly config?: ClawConfig
  readonly tui?: ClawTuiConfig
    readonly setup?: Setup
}) {
  const project = options.project
  const name = project?.name
  if (name !== undefined)
    yield* promise(() => nameProject(options.artifacts, name))
  const files = projectDirectory(options.artifacts, name)
  const configPath = join(files, ".claw", "claw.jsonc")
  const tuiPath = join(files, ".claw", "cli.json")
  if (project)
    yield* promise(() => initializeScriptProject(files, project))
  const [config, tui] = yield* Effect.all([
    promise(() => readConfig(configPath, "claw.jsonc")),
    promise(() => readConfig(tuiPath, "cli.json", {})),
  ], { concurrency: "unbounded" })
  deepMerge(config, options.config)
  deepMerge(tui, options.tui)
  if (options.setup !== undefined) {
    const protectGit =
      Boolean(options.project?.git) || (yield* promise(() => hasGitMetadata(files)))
    const setup: Effect.Effect<void, unknown> = options.setup({
      fs: createScriptFileSystem(files, { git: protectGit }),
      config,
      tuiConfig: tui,
    })
    if (!Effect.isEffect(setup))
      return yield* Effect.fail(new Error("setup must return an Effect"))
    yield* setup
  }
  yield* Effect.all([
    promise(() => Bun.write(configPath, `${JSON.stringify(config, undefined, 2)}\n`)),
    promise(() => Bun.write(tuiPath, `${JSON.stringify(tui, undefined, 2)}\n`)),
  ], { concurrency: "unbounded" })
    if (options.project?.git)
      yield* promise(() => commitScriptProject(files))
    return undefined
  })

const promise = <A>(evaluate: () => PromiseLike<A>) =>
  Effect.tryPromise({
    try: evaluate,
    catch: (cause) => cause instanceof Error ? cause : new Error(String(cause)),
  })

async function readConfig(
  path: string,
  name: string,
  fallback?: ClawConfig,
): Promise<ClawConfig> {
  const file = Bun.file(path)
  let value: unknown
  try {
    value = await file.exists()
      ? Bun.JSONC.parse(await file.text())
      : structuredClone(fallback ?? defaultConfig)
  } catch (cause) {
    throw new Error(`invalid .claw/${name}`, { cause })
  }
  if (!isJsonObject(value))
    throw new Error(`invalid .claw/${name}: expected a JSON object`)
  return value
}

function deepMerge(target: ClawConfig, source: ClawConfig | undefined) {
  if (source === undefined) return target
  for (const [key, value] of Object.entries(source)) {
    const existing = target[key]
    if (isJsonObject(existing) && isJsonObject(value)) {
      deepMerge(existing, value)
    } else {
      target[key] = structuredClone(value)
    }
  }
  return target
}

function isJsonObject(value: unknown): value is ClawConfig {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
