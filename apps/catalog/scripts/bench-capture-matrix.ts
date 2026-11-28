const revision = process.argv[2] ?? "HEAD"
const claw = process.argv[3] ?? new URL("../../../../claw/", import.meta.url).pathname
const startedAt = performance.now()
const child = Bun.spawn(
  [
    process.execPath,
    "./scripts/capture-claw-drive.ts",
    "--claw",
    claw,
    "--revision",
    revision,
    "--theme",
    "claw",
    "--theme",
    "tokyonight",
    "--theme",
    "everforest",
    "--jobs",
    "3",
  ],
  { cwd: import.meta.dir + "/..", stdout: "inherit", stderr: "inherit" },
)

if ((await child.exited) !== 0) throw new Error("Capture matrix benchmark failed")
console.log(`METRIC capture_matrix_total_ms=${Math.round(performance.now() - startedAt)}`)
