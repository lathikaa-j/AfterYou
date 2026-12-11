import { spawn } from "node:child_process";
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev"], { stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_USE_MOCK_API: "true" } });
child.on("exit", code => { process.exitCode = code ?? 1; });
