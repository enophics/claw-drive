import { Effect, Llm, defineScript } from "claw-drive"

// Run against a source checkout or a packaged Desktop:
//   claw-drive start --script test/manual/gui-smoke.ts --dev "$CLAW_DEV"
//   CLAW_GUI_APP=/Applications/Claw.app claw-drive start --script test/manual/gui-smoke.ts
export default defineScript({
  launch: "gui",
  gui: process.env.CLAW_GUI_APP ? { app: process.env.CLAW_GUI_APP } : {},
  project: {
    git: true,
    files: { "README.md": "# GUI smoke test\n" },
  },
  run: ({ gui, llm }) =>
    Effect.gen(function* () {
      yield* llm.queue(Llm.text("GUI_SMOKE_OK"))
      yield* Effect.promise(async () => {
        const overlay = gui.locator('[data-component="startup-overlay"]')
        if (await overlay.count()) await overlay.waitFor({ state: "hidden" })
        const editor = gui.locator('[data-component="composer-editor"]')
        await editor.waitFor()
        await editor.fill("Run the GUI smoke test.")
        await editor.press("Enter")
        await gui.getByText("GUI_SMOKE_OK", { exact: true }).waitFor()
      })
    }),
})
