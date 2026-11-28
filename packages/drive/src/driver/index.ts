import * as Effect from "effect/Effect"
import * as Cause from "effect/Cause"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as ClawInstance from "../instance/runtime.js"
import * as SimulationConnector from "../simulation/connector.js"
import type {
  ClawConfig,
  ClawTuiConfig,
  Project,
  Setup,
} from "../project.js"
import * as ClawTui from "./client.js"
import type * as ClawSdk from "./claw.js"
import { error, type ClawDriverError } from "./error.js"
import type * as LlmController from "./llm-controller.js"
import type {
  LlmControllerError,
  LlmSettlementError,
} from "./llm-controller.js"
import type * as ClawNetwork from "./network.js"
import * as ClawProject from "./project.js"
import * as PreparedDriver from "./prepared.js"
import * as ClawServer from "./server.js"
import type * as ClawUi from "./ui.js"
import type { Llm } from "./llm.js"
import type { RunReport } from "./report.js"
import * as ToolController from "../tool/controller.js"
import type * as Tool from "../tool/index.js"

export interface Options {
  readonly project?: Project
  readonly config?: ClawConfig
  readonly tuiConfig?: ClawTuiConfig
  readonly setup?: Setup
  readonly tools?: Tool.Configuration
  readonly tui?: ClawTui.TuiOptions
  readonly claw?: ClawServer.Target
  /** Routes every launched TUI through a controllable chaos network proxy. */
  readonly network?: boolean
  /** Simulated LLM timeouts, e.g. a longer settlementTimeout for hang scenarios. */
  readonly llm?: LlmController.Options
  readonly keepArtifacts?: boolean
}

export interface Driver {
  /** Generated SDK client connected to this driver's private Claw service. */
  readonly claw: ClawSdk.Claw
  readonly tui: ClawTui.Tui
  /** Convenience alias for the primary TUI's UI. */
  readonly ui: ClawUi.Ui
  readonly llm: Llm
  /** Chaos network controls. Operations require the network option. */
  readonly network: ClawNetwork.Network
  /** Runtime controls for tools declared by name in the driver options. */
  readonly tools: Tool.Controls
  readonly tuis: ClawTui.Tuis
  readonly artifacts: string
  /** The isolated project directory Claw runs in. */
  readonly directory: string
  /**
   * Variables that point another process, such as `claw run` or an SDK
   * client using service discovery, at this driver's isolated Claw.
   * Spread them over `process.env` when spawning.
   */
  readonly environment: Readonly<Record<string, string>>
  /** Validates queued LLM work, stops TUIs, and exports recordings. */
  readonly settle: () => Effect.Effect<
    RunReport,
    | LlmControllerError
    | LlmSettlementError
    | ClawDriverError
    | ClawUi.OperationError
  >
}

const makeWithServices = Effect.fn("ClawDriver.makeWithServices")(
  function* (options: Options = {}) {
    const toolController = yield* ToolController.make(options.tools)
    const project = yield* ClawProject.make({
      project: options.project,
      config: options.config,
      tui: options.tuiConfig,
      setup: ToolController.composeSetup(toolController, options.setup),
      keepArtifacts: options.keepArtifacts,
    })
    const instance = yield* ClawInstance.make({
      artifacts: project.artifacts,
      directory: project.directory,
      name: `library-${crypto.randomUUID().slice(0, 12)}`,
      scripted: true,
      command: options.claw?.command,
      dev: options.claw?.dev,
      env: options.claw?.env,
      network: options.network,
      visible: options.claw?.visible,
    }, toolController).pipe(Effect.mapError((cause) => error("server.prepare", cause)))
    const prepared = yield* PreparedDriver.makeWithServices(instance, {
      visible: options.claw?.visible,
      tui: options.tui,
      artifactsRetained: options.keepArtifacts ?? false,
      compatibility: options.claw?.compatibility,
      ...(options.llm === undefined ? {} : { llm: options.llm }),
    })
    if (prepared.driver === undefined)
      return yield* Effect.die(
        new Error("automatic driver did not launch a TUI"),
      )
    return { driver: prepared.driver, failure: prepared.failure }
  },
)

type MakeWithServices = ReturnType<typeof makeWithServices>
const layer = Layer.merge(SimulationConnector.layer, NodeServices.layer)

const makeManaged = (
  options: Options = {},
): Effect.Effect<
  Effect.Success<MakeWithServices>,
  Effect.Error<MakeWithServices>,
  Scope.Scope
> =>
  makeWithServices(options).pipe(
    Effect.provide(layer),
  )

export const make = (options: Options = {}) =>
  makeManaged(options).pipe(Effect.map(({ driver }) => driver))

type Program<A, E, R> = (
  driver: Driver,
) => Effect.Effect<A, E, R>

const runReport = <A, E, R>(
  options: Options,
  f: Program<A, E, R>,
) =>
  Effect.scoped(
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const { driver, failure } = yield* makeManaged(options)
        const useExit = yield* Effect.exit(
          restore(Effect.raceFirst(f(driver), failure)),
        )
        const settlement = yield* Effect.exit(driver.settle())
        if (Exit.isFailure(useExit) && Exit.isFailure(settlement))
          return yield* Effect.failCause(
            Cause.combine(useExit.cause, settlement.cause),
          )
        if (Exit.isFailure(useExit)) return yield* Effect.failCause(useExit.cause)
        if (Exit.isFailure(settlement))
          return yield* Effect.failCause(settlement.cause)
        return { value: useExit.value, report: settlement.value }
      }),
    ),
  )

export function useReport<A, E, R>(
  f: Program<A, E, R>,
): ReturnType<typeof runReport<A, E, R>>
export function useReport<A, E, R>(
  options: Options,
  f: Program<A, E, R>,
): ReturnType<typeof runReport<A, E, R>>
export function useReport<A, E, R>(
  optionsOrProgram: Options | Program<A, E, R>,
  program?: Program<A, E, R>,
) {
  if (typeof optionsOrProgram === "function")
    return runReport({}, optionsOrProgram)
  if (program === undefined)
    return Effect.die(new Error("ClawDriver.useReport requires a program"))
  return runReport(optionsOrProgram, program)
}

const run = <A, E, R>(options: Options, program: Program<A, E, R>) =>
  runReport(options, program).pipe(Effect.map(({ value }) => value))

export function use<A, E, R>(
  f: Program<A, E, R>,
): ReturnType<typeof run<A, E, R>>
export function use<A, E, R>(
  options: Options,
  f: Program<A, E, R>,
): ReturnType<typeof run<A, E, R>>
export function use<A, E, R>(
  optionsOrProgram: Options | Program<A, E, R>,
  program?: Program<A, E, R>,
) {
  return typeof optionsOrProgram === "function"
    ? run({}, optionsOrProgram)
    : program === undefined
      ? Effect.die(new Error("ClawDriver.use requires a program"))
      : run(optionsOrProgram, program)
}

export { ClawDriverError } from "./error.js"
export { GuiLaunchError } from "./gui.js"
export {
  LlmControllerError,
  LlmModeError,
  LlmSettlementError,
} from "./llm-controller.js"
export {
  UiCapabilityError,
  UiElementAmbiguousError,
  UiNodeAmbiguousError,
  UiPredicateError,
  UiScreenshotError,
  UiTimeoutError,
  UiWaitOptionsError,
  UiWaitTimeoutError,
} from "./ui.js"
export { SimulationRequestError } from "../simulation/rpc.js"
export {
  SimulationCompatibilityError,
  SimulationConnectionError,
} from "../simulation/connector.js"
export type {
  CompatibilityPolicy,
  EndpointCompatibility,
} from "../simulation/connector.js"
export type {
  Recording,
  Tui,
  TuiLaunchError,
  TuiOptions,
  Tuis,
} from "./client.js"
export type { Llm } from "./llm.js"
export type { Network, NetworkConditions } from "./network.js"
export type { Target as ClawTarget } from "./server.js"
export type { Claw } from "./claw.js"
export type { ScreenshotError, Ui } from "./ui.js"
export type { Gui, GuiOptions } from "./gui.js"
export type {
  Project,
  ProjectFileSystem,
  Setup,
  SetupContext,
} from "../project.js"
export * from "./report.js"
