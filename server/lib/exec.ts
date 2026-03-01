import { $ } from "bun";

export async function exec(cmd: string[]): Promise<string> {
  const proc = Bun.spawn(cmd, {
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = await new Response(proc.stdout).text();
  await proc.exited;
  return stdout.trim();
}

export async function execShell(command: string): Promise<string> {
  const result = await $`sh -c ${command}`.text();
  return result.trim();
}
