import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as ClawInstance from "../instance/runtime.js"
import * as SimulationConnector from "../simulation/connector.js"
import * as ClawTui from "./client.js"
import { error, type ClawDriverError } from "./error.js"
import type {
  Driver,
  Llm,
} from "./index.js"
import type * as LlmController from "./llm-controller.js"
import type { LlmControllerError } from "./llm-controller.js"
import * as ClawNetwork from "./network.js"
import * as ClawServer from "./server.js"
import * as SharedEffect from "./shared.js"
import type * as ClawUi from "./ui.js"
import { decodeRunReport } from "./report.js"

export interface Options {
  readonly visible?: boolean
  readonly tui?: ClawTui.TuiOptions
  readonly launch?: "automatic" | "manual"
  readonly tuiName?: string
  readonly artifactsRetained?: boolean
  readonly compatibility?: SimulationConnector.CompatibilityPolicy
  readonly llm?: LlmController.Options
}

export interface Prepared {
  readonly driver: Driver | undefined
  readonly primary: ClawTui.Tui | undefined
  readonly llm: Llm
  readonly network: ClawNetwork.Network
  readonly tools: Driver["tools"]
  readonly tuis: ClawTui.Tuis
  readonly server: Pick<ClawServer.Server, "launch" | "kill">
  readonly artifacts: string
  readonly directory: string
  readonly environment: Driver["environment"]
  readonly settle: Driver["settle"]
  readonly failure: Effect.Effect<never, LlmControllerError | ClawDriverError>
  readonly unexpectedTuiExit: ClawTui.Control["unexpectedExit"]
}

export const makeWithServices = Effect.fn("ClawDriver.makePreparedWithServices")(
  function* (
    instance: ClawInstance.Instance,
    options: Options,
  ) {
    const server = yield* ClawServer.make({
      instance,
      target: {
        visible: options.visible,
        compatibility: options.compatibility,
      },
      ...(options.llm === undefined ? {} : { llm: options.llm }),
    })
    const network = ClawNetwork.make(instance.network)
    const claw = (options.launch ?? "automatic") === "automatic"
      ? yield* server.launch()
      : undefined
    const primary = (options.launch ?? "automatic") === "automatic"
      ? options.tuiName === undefined
        ? yield* server.tuis.launch(options.tui)
        : yield* server.tuis.launch(options.tuiName, options.tui)
      : undefined
    const complete = (
      tuis: Effect.Effect<
        ReadonlyArray<string>,
        ClawDriverError | ClawUi.OperationError
      >,
    ) =>
      Effect.gen(function* () {
        const llm = yield* Effect.exit(server.llm.settle())
        const tools = yield* Effect.exit(
          server.settleTools.pipe(
            Effect.mapError((cause) => error("tools.settle", cause)),
          ),
        )
        const shutdown = yield* Effect.exit(server.llm.shutdown())
        const tuiExit = yield* Effect.exit(tuis)
        const settled = Exit.asVoidAll([llm, tools, shutdown, tuiExit])
        if (Exit.isFailure(settled)) return yield* Effect.failCause(settled.cause)
        const compatibility = [
          ...(yield* server.compatibility),
          ...(yield* server.tuis.compatibility),
        ]
        const recordings = Exit.isSuccess(tuiExit) ? tuiExit.value : []
        const report = yield* decodeRunReport({
          artifacts: instance.artifacts,
          retained: options.artifactsRetained ?? true,
          recordings,
          compatibility,
        }).pipe(
          Effect.mapError((cause) => error("report.make", cause)),
        )
        return report
      })
    const settle = yield* SharedEffect.make(complete(server.tuis.settle()))
    yield* Effect.addFinalizer(() => server.llm.shutdown())
    const llm: Llm = server.llm
    const driver: Driver | undefined = primary === undefined || claw === undefined
      ? undefined
      : {
          claw,
          tui: primary,
          ui: primary.ui,
          llm,
          network,
          tools: server.tools,
          tuis: server.tuis,
          artifacts: instance.artifacts,
          directory: instance.directory,
          environment: instance.environment,
          settle: () => settle,
        }
    return {
      driver,
      primary,
      llm,
      network,
      tools: server.tools,
      tuis: server.tuis,
      server,
      artifacts: instance.artifacts,
      directory: instance.directory,
      environment: instance.environment,
      settle: () => settle,
      failure: Effect.raceFirst(
        server.failure,
        server.tuis.unexpectedExit.pipe(
          Effect.flatMap(({ name, status }) =>
            Effect.fail(
              error(
                "tui.exit",
                `Claw TUI "${name}" exited with status ${status}`,
              ),
            ),
          ),
        ),
      ),
      unexpectedTuiExit: server.tuis.unexpectedExit,
    } satisfies Prepared
  },
)

export const make = (
  instance: ClawInstance.Instance,
  options: Options,
) =>
  makeWithServices(instance, options).pipe(
    Effect.provide(SimulationConnector.layer),
  )
