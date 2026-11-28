import type * as Effect from "effect/Effect"
import type * as Tool from "../tool/index.js"
import type * as ClawUi from "../driver/ui.js"
import type * as ClawTui from "../driver/client.js"
import type * as ClawGui from "../driver/gui.js"
import type { Llm } from "../driver/llm.js"
import type { Options as LlmOptions } from "../driver/llm-controller.js"
import type { Network } from "../driver/network.js"
import type * as ClawServer from "../driver/server.js"
import type * as ClawSdk from "../driver/claw.js"
import type {
  ClawConfig,
  ClawTuiConfig,
  Project,
  ProjectFileSystem,
  Setup,
} from "../project.js"
export type * from "../project.js"
export type ScriptServerLaunchError = Effect.Error<
  ReturnType<ClawServer.Server["launch"]>
>
export type ScriptServerKillError = Effect.Error<
  ReturnType<ClawServer.Server["kill"]>
>

export interface ScriptServer {
  /** Launches the one shared Claw server for this script. */
  launch(): Effect.Effect<ClawSdk.Claw, ScriptServerLaunchError>
  /** Stops the shared server. It may be launched again afterward. */
  kill(): Effect.Effect<void, ScriptServerKillError>
}

export interface ScriptContext {
  /** Generated SDK client connected to this script's private Claw service. */
  readonly claw: ClawSdk.Claw
  readonly fs: ProjectFileSystem
  readonly tui: ClawTui.Tui
  /** Convenience alias for the primary TUI's UI. */
  readonly ui: ClawUi.Ui
  /** Claw Desktop, available when the script sets `launch: "gui"`. */
  readonly gui: undefined
  readonly tuis: ClawTui.Tuis
  readonly server: ScriptServer
  readonly llm: Llm
  /** Chaos network controls. Operations require the script's network option. */
  readonly network: Network
  /** Runtime controls for tools declared by name on the script. */
  readonly tools: Tool.Controls
  readonly artifacts: string
  /** The isolated project directory Claw runs in. */
  readonly directory: string
  /**
   * Variables that point another process, such as `claw run` or an SDK
   * client using service discovery, at this script's isolated Claw.
   * Spread them over `process.env` when spawning.
   */
  readonly environment: Readonly<Record<string, string>>
}

export interface GuiScriptContext extends Omit<ScriptContext, "tui" | "ui" | "gui"> {
  readonly tui: undefined
  readonly ui: undefined
  /** Playwright page for the Claw Desktop window. */
  readonly gui: ClawGui.Gui
}

export interface ManualScriptContext extends Omit<ScriptContext, "claw" | "tui" | "ui"> {
  readonly tui: null
  readonly ui: null
}

export type ScriptRun = (context: ScriptContext) => Effect.Effect<void, unknown>
export type GuiScriptRun = (context: GuiScriptContext) => Effect.Effect<void, unknown>
export type ManualScriptRun = (
  context: ManualScriptContext,
) => Effect.Effect<void, unknown>

export interface AutomaticScriptDefinition {
  /** Declares the isolated project Claw runs against. */
  readonly project?: Project
  /** Claw configuration merged over project fixture configuration. */
  readonly config?: ClawConfig
  /** Claw TUI configuration merged over project fixture configuration. */
  readonly tuiConfig?: ClawTuiConfig
  /** Runs once before Claw starts. */
  readonly setup?: Setup
  /** Declares runtime-controlled tool names or fixed replacements before Claw starts. */
  readonly tools?: Tool.Configuration
  /** Routes every launched TUI through a controllable chaos network proxy. */
  readonly network?: boolean
  /** Simulated LLM timeouts, e.g. a longer settlementTimeout for hang scenarios. */
  readonly llm?: LlmOptions
  /** Configures the automatically launched primary TUI. */
  readonly tui?: ClawTui.TuiOptions
  /** Runs after the UI and LLM connections are ready, and again after restart. */
  readonly run: ScriptRun
}

export interface ManualScriptDefinition {
  /** The server and every TUI are launched explicitly by the script. */
  readonly launch: "manual"
  /** Declares the isolated project Claw runs against. */
  readonly project?: Project
  /** Claw configuration merged over project fixture configuration. */
  readonly config?: ClawConfig
  /** Claw TUI configuration merged over project fixture configuration. */
  readonly tuiConfig?: ClawTuiConfig
  /** Runs once before Claw starts. */
  readonly setup?: Setup
  /** Declares runtime-controlled tool names or fixed replacements before Claw starts. */
  readonly tools?: Tool.Configuration
  /** Routes every launched TUI through a controllable chaos network proxy. */
  readonly network?: boolean
  /** Simulated LLM timeouts, e.g. a longer settlementTimeout for hang scenarios. */
  readonly llm?: LlmOptions
  /** Defaults for TUIs launched by the script. */
  readonly tui?: ClawTui.TuiOptions
  /** Runs after the shared service and LLM connection are ready. */
  readonly run: ManualScriptRun
}

export interface GuiScriptDefinition extends Omit<ManualScriptDefinition, "launch" | "run"> {
  /** The server and Claw Desktop are launched automatically. */
  readonly launch: "gui"
  /** Selects and configures the Desktop app. */
  readonly gui?: ClawGui.GuiOptions
  /** Runs after Desktop is connected to the shared service. */
  readonly run: GuiScriptRun
}

export type ScriptDefinitionInput =
  | AutomaticScriptDefinition
  | GuiScriptDefinition
  | ManualScriptDefinition

export type ScriptDefinition = ScriptDefinitionInput & {
  readonly kind: "claw-drive/script"
}
