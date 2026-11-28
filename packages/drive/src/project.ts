import type * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<JsonValue>
  | { readonly [key: string]: JsonValue }

export type JsonObject = { [key: string]: JsonValue }

/** Claw's semantic project configuration, written to claw.jsonc. */
export interface ClawConfig extends JsonObject {}

/** Claw V2 CLI configuration, written to .claw/cli.json in the isolated config directory. */
export interface ClawTuiConfig extends JsonObject {}

export class FileSystemError extends Schema.TaggedError<FileSystemError>()(
  "FileSystemError",
  {
    path: Schema.String,
    cause: Schema.Defect(),
    message: Schema.String,
  },
) {}

export interface ProjectFileSystem {
  /** Writes inside the isolated project and creates parent directories. */
  writeFile(
    path: string,
    contents: string | Uint8Array,
  ): Effect.Effect<void, FileSystemError>
}

export interface SetupContext {
  readonly fs: ProjectFileSystem
  /** The current Claw config object. Mutate it to customize the run. */
  readonly config: ClawConfig
  /** The current Claw V2 CLI config object. Mutate it to customize the run. */
  readonly tuiConfig: ClawTuiConfig
}

export interface Project {
  /**
   * Directory name of the isolated project, shown by Claw as `~/<name>`.
   * Defaults to `files`.
   */
  readonly name?: string
  /** Files written into the isolated project before setup runs. */
  readonly files?: Readonly<Record<string, string | Uint8Array>>
  /** Initializes the project as a Git repository and commits its pre-launch state. */
  readonly git?: boolean
}

export type Setup = (
  context: SetupContext,
) => Effect.Effect<void, unknown>
