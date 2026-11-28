import * as Schema from "effect/Schema"

export class ClawDriverError extends Schema.TaggedError<ClawDriverError>()(
  "ClawDriverError",
  {
    operation: Schema.String,
    message: Schema.String,
  },
) {}

export const error = (operation: string, cause: unknown) =>
  cause instanceof ClawDriverError
    ? cause
    : new ClawDriverError({
        operation,
        message: cause instanceof Error ? cause.message : String(cause),
      })
