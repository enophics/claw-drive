import type * as ClawServer from "./server.js"

/** Live control over the simulated model shared by every connected TUI. */
export interface Llm {
  readonly queue: ClawServer.Server["llm"]["queue"]
  readonly send: ClawServer.Server["llm"]["send"]
  readonly serve: ClawServer.Server["llm"]["serve"]
  readonly title: ClawServer.Server["llm"]["title"]
}
