import type { ElectrobunConfig } from "electrobun";

export default {
  app: {
    name: "Dizzy",
    identifier: "dev.dizzy.dashboard",
    version: "1.0.0",
    urlSchemes: ["dizzy"],
  },
  runtime: {
    exitOnLastWindowClosed: false,
  },
  build: {
    bun: {
      entrypoint: "src/bun/index.ts",
    },
    views: {
      mainview: {
        entrypoint: "src/mainview/index.ts",
      },
      settings: {
        entrypoint: "src/settings/index.ts",
      },
    },
    copy: {
      "src/mainview/index.html": "views/mainview/index.html",
      "src/mainview/index.css": "views/mainview/index.css",
      "src/mainview/logo.svg": "views/mainview/logo.svg",
      "src/settings/index.html": "views/settings/index.html",
      "src/settings/index.css": "views/settings/index.css",
    },
    useAsar: true,
    mac: {
      bundleCEF: false,
      defaultRenderer: "native",
    },
    linux: {
      bundleCEF: false,
    },
    win: {
      bundleCEF: false,
      defaultRenderer: "native",
    },
  },
} satisfies ElectrobunConfig;
