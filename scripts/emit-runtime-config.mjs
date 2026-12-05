#!/usr/bin/env node
// Writes public/__shipsite/runtime.json from the deploy environment.
//
// NEXT_PUBLIC_BUILD_ENV is "production" only on the production build (the
// deploy agent sets it for `npx wrangler deploy --env production`). Anything
// else, including an unset value and a preview deploy, is preview. The page
// reads this file at load so a visit is counted for the site that was actually
// built, not for a host name the visitor typed.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const environment = process.env.NEXT_PUBLIC_BUILD_ENV === "production" ? "production" : "preview";
const dir = join("public", "__shipsite");
await mkdir(dir, { recursive: true });
await writeFile(join(dir, "runtime.json"), JSON.stringify({ environment }) + "\n");
console.log(`runtime-config: environment=${environment}`);
