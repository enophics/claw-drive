import * as Schema from "effect/Schema"

export class ClawInstanceError extends Schema.TaggedError<ClawInstanceError>()(
  "ClawInstanceError",
  {
    operation: Schema.String,
    message: Schema.String,
  },
) {}

/** Coerces any cause into an `ClawInstanceError`, preserving existing ones. */
export function instanceError(operation: string, cause: unknown) {
  if (cause instanceof ClawInstanceError) return cause
  return new ClawInstanceError({
    operation,
    message: cause instanceof Error ? cause.message : String(cause),
  })
}
