import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";
import { readdir, readFile } from "fs/promises";
import path from "path";

const app = new Hono();

const SITES_AVAILABLE = "/etc/nginx/sites-available";
const SITES_ENABLED = "/etc/nginx/sites-enabled";

// Validate site name — only allow simple filenames (no slashes, dots-dots, shell chars)
function isValidSiteName(name: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) && !name.includes("..") && name.length < 100;
}

interface SiteInfo {
  name: string;
  enabled: boolean;
  serverNames: string[];
  listenPorts: string[];
  proxyPass?: string;
  root?: string;
  ssl: boolean;
  config: string;
}

function parseSiteConfig(name: string, content: string, enabled: boolean): SiteInfo {
  const serverNames: string[] = [];
  const listenPorts: string[] = [];
  let proxyPass: string | undefined;
  let root: string | undefined;
  let ssl = false;

  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("server_name ")) {
      const names = trimmed.replace("server_name ", "").replace(";", "").trim().split(/\s+/);
      serverNames.push(...names.filter((n) => n !== "_"));
    }
    if (trimmed.startsWith("listen ")) {
      listenPorts.push(trimmed.replace("listen ", "").replace(";", "").trim());
      if (trimmed.includes("ssl")) ssl = true;
    }
    if (trimmed.startsWith("proxy_pass ")) {
      proxyPass = trimmed.replace("proxy_pass ", "").replace(";", "").trim();
    }
    if (trimmed.startsWith("root ")) {
      root = trimmed.replace("root ", "").replace(";", "").trim();
    }
    if (trimmed.includes("ssl_certificate")) ssl = true;
  }

  return { name, enabled, serverNames, listenPorts, proxyPass, root, ssl, config: content };
}

// GET /sites — list all sites
app.get("/sites", async (c) => {
  try {
    const available = await readdir(SITES_AVAILABLE).catch(() => []);
    const enabled = await readdir(SITES_ENABLED).catch(() => []);
    const enabledSet = new Set(enabled);

    const sites: SiteInfo[] = [];
    for (const name of available) {
      try {
        const content = await readFile(path.join(SITES_AVAILABLE, name), "utf-8");
        sites.push(parseSiteConfig(name, content, enabledSet.has(name)));
      } catch {}
    }

    return c.json(sites);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /sites/:name — get site config
app.get("/sites/:name", async (c) => {
  const name = c.req.param("name");
  if (!isValidSiteName(name)) return c.json({ error: "Invalid site name" }, 400);
  try {
    const content = await readFile(path.join(SITES_AVAILABLE, name), "utf-8");
    const enabled = await readdir(SITES_ENABLED).catch(() => []);
    return c.json(parseSiteConfig(name, content, enabled.includes(name)));
  } catch (err: any) {
    return c.json({ error: err.message }, 404);
  }
});

// POST /sites/:name/enable — enable a site
app.post("/sites/:name/enable", async (c) => {
  const name = c.req.param("name");
  if (!isValidSiteName(name)) return c.json({ error: "Invalid site name" }, 400);
  try {
    const { exec: execArr } = await import("../lib/exec.ts");
    await execArr(["ln", "-sf", `${SITES_AVAILABLE}/${name}`, `${SITES_ENABLED}/${name}`]);
    await execShell("nginx -t 2>&1");
    await execShell("systemctl reload nginx 2>&1");
    return c.json({ ok: true, action: "enabled", site: name });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /sites/:name/disable — disable a site
app.post("/sites/:name/disable", async (c) => {
  const name = c.req.param("name");
  if (!isValidSiteName(name)) return c.json({ error: "Invalid site name" }, 400);
  try {
    const { exec: execArr } = await import("../lib/exec.ts");
    await execArr(["rm", "-f", `${SITES_ENABLED}/${name}`]);
    await execShell("systemctl reload nginx 2>&1");
    return c.json({ ok: true, action: "disabled", site: name });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /ssl — SSL certificate info
app.get("/ssl", async (c) => {
  try {
    const certs: any[] = [];
    // Check certbot certificates
    const raw = await execShell("certbot certificates 2>&1").catch(() => "");
    const blocks = raw.split("Certificate Name:").filter((b) => b.trim());

    for (const block of blocks) {
      const lines = block.split("\n");
      const name = lines[0]?.trim();
      let domains = "";
      let expiry = "";
      let path = "";

      for (const line of lines) {
        const t = line.trim();
        if (t.startsWith("Domains:")) domains = t.replace("Domains:", "").trim();
        if (t.startsWith("Expiry Date:")) expiry = t.replace("Expiry Date:", "").trim();
        if (t.startsWith("Certificate Path:")) path = t.replace("Certificate Path:", "").trim();
      }

      if (name) {
        certs.push({ name, domains: domains.split(/\s+/), expiry, path });
      }
    }

    return c.json(certs);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /status — nginx status
app.get("/status", async (c) => {
  try {
    const status = await execShell("systemctl is-active nginx 2>/dev/null").catch(() => "unknown");
    const test = await execShell("nginx -t 2>&1").catch((e) => e.message);
    const version = await execShell("nginx -v 2>&1").catch(() => "unknown");
    const connections = await execShell(
      "ss -tlnp | grep ':80\\|:443' 2>/dev/null"
    ).catch(() => "");

    return c.json({
      status: status.trim(),
      configTest: test.trim(),
      version: version.trim(),
      connections: connections.split("\n").filter((l) => l.trim()).length,
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /reload — reload nginx
app.post("/reload", async (c) => {
  try {
    const test = await execShell("nginx -t 2>&1");
    if (!test.includes("successful")) {
      return c.json({ error: `Config test failed: ${test}` }, 400);
    }
    await execShell("systemctl reload nginx 2>&1");
    return c.json({ ok: true, message: "Nginx reloaded" });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
