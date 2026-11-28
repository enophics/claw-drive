import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"
import { captureMatrixManifest, captureSetId, captureSetLabel, parseCaptureOptions } from "../scripts/capture-sets"

describe("capture revision sets", () => {
  test("parses repeated revisions and themes", () => {
    expect(
      parseCaptureOptions(
        [
          "--claw",
          "./claw",
          "--revision",
          "v2~1",
          "--revision",
          "v2",
          "--theme",
          "claw",
          "--theme",
          "rosepine",
        ],
        "/default",
      ),
    ).toEqual({
      claw: resolve("claw"),
      revisions: ["v2~1", "v2"],
      themes: ["claw", "rosepine"],
      flow: undefined,
      fresh: false,
      jobs: 3,
      workerOutput: undefined,
      workerVariantId: undefined,
    })
  })

  test("accepts the parent-planned worker variant ID", () => {
    expect(
      parseCaptureOptions(
        ["--worker-output", ".tmp/workers", "--worker-variant-id", "abc123-claw"],
        "/tmp/claw",
      ).workerVariantId,
    ).toBe("abc123-claw")
  })

  test("defaults to the canonical v2 branch instead of a stale checkout HEAD", () => {
    expect(parseCaptureOptions([], "/claw").revisions).toEqual(["origin/v2"])
  })

  test("selects one flow and deliberately refreshes its prepared worktree", () => {
    expect(parseCaptureOptions(["--flow", "search-lifecycle", "--fresh"], "/claw")).toMatchObject({
      flow: "search-lifecycle",
      fresh: true,
    })
  })

  test("derives stable theme IDs and labels", () => {
    expect(captureSetId("ABCDEF1234567890", undefined)).toBe("abcdef123456")
    expect(captureSetId("ABCDEF1234567890", "One Dark")).toBe("one-dark")
    expect(captureSetId("ABCDEF1234567890", "One Dark", true)).toBe("abcdef123456-one-dark")
    expect(captureSetLabel("abcdef1234567890", "claw")).toBe("Claw")
    expect(captureSetLabel("abcdef1234567890", "tokyonight")).toBe("Tokyo Night")
    expect(captureSetLabel("abcdef1234567890", "everforest")).toBe("Everforest")
  })

  test("publishes only the requested theme matrix", () => {
    const variant = {
      id: "claw",
      label: "Claw",
      source: "claw",
      revision: "a".repeat(40),
      ref: "HEAD",
      committedAt: "2026-08-12T12:00:00Z",
      theme: "claw",
    }
    const manifest = captureMatrixManifest(
      [variant],
      [
        {
          id: "home",
          title: "Home",
          category: "system",
          frames: [{ variantId: "claw", src: "captures/claw/home.frame.json", cols: 2, rows: 2 }],
        },
      ],
    )

    expect(manifest.variants).toEqual([variant])
    expect(manifest.captures[0]?.frames).toEqual([
      { variantId: "claw", src: "captures/claw/home.frame.json", cols: 2, rows: 2 },
    ])
  })
})
