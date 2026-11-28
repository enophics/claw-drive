import { defineScript } from "claw-drive"
import * as Effect from "effect/Effect"

export default defineScript({
  run: () => Effect.gen(function* () {
    yield* Effect.never
  }),
})
