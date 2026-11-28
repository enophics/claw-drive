import { mkdir } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { Effect } from "effect"
import { ClawDriver } from "claw-drive"
import { executableStates } from "../scenarios"
import { catalogScenarioRuntime } from "../scenarios/runtime"

const defaultClaw = fileURLToPath(new URL("../../../../claw/", import.meta.url))
const options = parseArgs(process.argv.slice(2))
const selected = executableStates.find((entry) => entry.address === options.address)

if (!selected) {
  const known = executableStates.map((entry) => entry.address)
  throw new Error(`Unknown catalog state ${JSON.stringify(options.address)}. Known states:\n${known.join("\n")}`)
}

await Effect.runPromise(
  ClawDriver.use(catalogScenarioRuntime({ claw: options.claw, theme: options.theme }), (driver) =>
    selected.run(driver, () =>
      Effect.gen(function* () {
        const frame = yield* driver.ui.capture()
        yield* Effect.promise(() => mkdir(dirname(options.output), { recursive: true }))
        yield* Effect.promise(() =>
          Bun.write(options.output, `${JSON.stringify({ format: "claw-terminal-frame-v1", ...frame })}\n`),
        )
      }),
    ),
  ),
)

console.log(options.output)

function parseArgs(args: ReadonlyArray<string>) {
  const address = args[0]
  if (!address || address.startsWith("--")) {
    throw new Error("Usage: reproduce-state <flow-id/state-id> [--claw path] [--output path] [--theme name]")
  }
  let claw = defaultClaw
  let output = resolve(`.tmp/reproductions/${address.replace("/", "--")}.frame.json`)
  let theme: string | undefined
  for (let index = 1; index < args.length; index++) {
    const flag = args[index]
    const value = args[++index]
    if (!value) throw new Error(`${flag} requires a value`)
    if (flag === "--claw") claw = resolve(value)
    else if (flag === "--output") output = resolve(value)
    else if (flag === "--theme") theme = value
    else throw new Error(`Unknown argument ${flag}`)
  }
  return { address, claw, output, theme }
}
