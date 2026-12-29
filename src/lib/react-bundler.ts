import type { AppFiles } from "@/types/workspace";

/** 判断文件集合是否为 React 多文件项目 */
export function isReactProject(files: AppFiles): boolean {
  const keys = Object.keys(files);
  return keys.some(
    (k) =>
      k.endsWith(".jsx") ||
      k.endsWith(".tsx") ||
      /src\/(main|index|App)\.(js|jsx|ts|tsx)$/i.test(k) ||
      /from\s+['"]react['"]/.test(files[k] || "")
  );
}

/** 找出入口文件（优先 src/App.jsx / src/App.tsx / App.jsx） */
function findEntryPath(files: AppFiles): string {
  const keys = Object.keys(files);
  const preferred = [
    "src/App.jsx",
    "src/App.tsx",
    "src/App.js",
    "App.jsx",
    "App.tsx",
    "App.js",
  ];
  for (const p of preferred) {
    if (files[p]) return p;
  }
  return keys.find((k) => /\.(jsx|tsx)$/i.test(k)) || keys[0];
}

/**
 * 将多文件产物打包为可运行 iframe srcDoc：
 * - 若为 React 项目：使用本地 /vendor/ 下的 React 18 UMD + Babel Standalone 实时编译挂载
 * - 若为普通 HTML/CSS/JS 项目：直接内联 styles.css 与 app.js
 */
export function bundleFilesToSrcDoc(files: AppFiles, originBase = ""): string {
  if (!isReactProject(files)) {
    let html = files["index.html"] || `<!DOCTYPE html><html><body></body></html>`;
    const css = files["styles.css"] || files["src/styles.css"] || "";
    const js = files["app.js"] || files["src/app.js"] || "";
    if (css) {
      if (/<link[^>]+href=["'][^"']*styles\.css["'][^>]*>/i.test(html)) {
        html = html.replace(
          /<link[^>]+href=["'][^"']*styles\.css["'][^>]*>/i,
          `<style>\n${css}\n</style>`
        );
      } else {
        html = html.replace("</head>", `<style>\n${css}\n</style>\n</head>`);
      }
    }
    if (js) {
      if (/<script[^>]+src=["'][^"']*app\.js["'][^>]*><\/script>/i.test(html)) {
        html = html.replace(
          /<script[^>]+src=["'][^"']*app\.js["'][^>]*><\/script>/i,
          `<script>\n${js}\n</script>`
        );
      } else {
        html = html.replace("</body>", `<script>\n${js}\n</script>\n</body>`);
      }
    }
    return html;
  }

  const cssText = Object.entries(files)
    .filter(([k]) => k.endsWith(".css"))
    .map(([, v]) => v)
    .join("\n\n");

  const codeEntries: Record<string, string> = {};
  for (const [k, v] of Object.entries(files)) {
    if (/\.(jsx?|tsx?)$/i.test(k)) {
      const normalized = k.replace(/^\.?\//, "");
      codeEntries[normalized] = v;
    }
  }
  const entry = findEntryPath(codeEntries);
  const serializedFiles = JSON.stringify(codeEntries).replace(/<\//g, "<\\/");
  const prefix = originBase.replace(/\/+$/, "");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>React Preview</title>
  <style>
    * { box-sizing: border-box; }
    html, body, #root { margin: 0; padding: 0; min-height: 100%; }
    ${cssText}
  </style>
  <script src="${prefix}/vendor/react.production.min.js"></script>
  <script src="${prefix}/vendor/react-dom.production.min.js"></script>
  <script src="${prefix}/vendor/babel.min.js"></script>
</head>
<body>
  <div id="root"></div>
  <script>
    (function () {
      function reportError(err) {
        var msg = (err && (err.stack || err.message)) || String(err);
        try {
          window.parent.postMessage({ type: "preview-error", message: msg }, "*");
        } catch (e) {}
        var root = document.getElementById("root");
        if (root) {
          root.innerHTML =
            '<div style="padding:20px;font-family:ui-monospace,monospace;font-size:12px;color:#fda4af;background:#1a0f14;min-height:100vh;white-space:pre-wrap;">' +
            '预览运行出错：\\n\\n' + msg.replace(/</g, "&lt;") +
            '</div>';
        }
      }

      window.addEventListener("error", function (e) {
        reportError(e.error || e.message);
      });
      window.addEventListener("unhandledrejection", function (e) {
        reportError(e.reason);
      });

      var rawFiles = ${serializedFiles};
      var entryPath = ${JSON.stringify(entry)};
      var cache = {};

      function normalizePath(from, spec) {
        if (!spec.startsWith(".")) return spec;
        var baseParts = from.split("/").slice(0, -1);
        var relParts = spec.split("/");
        for (var i = 0; i < relParts.length; i++) {
          var part = relParts[i];
          if (!part || part === ".") continue;
          if (part === "..") baseParts.pop();
          else baseParts.push(part);
        }
        return baseParts.join("/");
      }

      function resolveKey(from, spec) {
        var base = normalizePath(from, spec);
        var tries = [
          base,
          base + ".jsx",
          base + ".js",
          base + ".tsx",
          base + ".ts",
          base + "/index.jsx",
          base + "/index.js",
        ];
        for (var i = 0; i < tries.length; i++) {
          if (Object.prototype.hasOwnProperty.call(rawFiles, tries[i])) return tries[i];
        }
        return null;
      }

      function requireModule(from, spec) {
        if (spec === "react") return window.React;
        if (spec === "react-dom" || spec === "react-dom/client") {
          return Object.assign({}, window.ReactDOM, {
            createRoot: window.ReactDOM.createRoot || function (el) {
              return { render: function (node) { window.ReactDOM.render(node, el); } };
            },
          });
        }
        if (spec.endsWith(".css")) return {};
        var key = resolveKey(from, spec);
        if (!key) {
          throw new Error("找不到模块: " + spec + " (from " + from + ")");
        }
        if (cache[key]) return cache[key].exports;
        var mod = { exports: {} };
        cache[key] = mod;
        var source = rawFiles[key];
        var transformed = window.Babel.transform(source, {
          filename: key,
          presets: [["env", { modules: "commonjs" }], ["react", { runtime: "classic" }]],
        }).code;
        var fn = new Function(
          "require", "module", "exports", "React", "ReactDOM",
          transformed
        );
        fn(
          function (sub) { return requireModule(key, sub); },
          mod,
          mod.exports,
          window.React,
          window.ReactDOM
        );
        return mod.exports;
      }

      try {
        if (!window.React || !window.ReactDOM || !window.Babel) {
          throw new Error("本地 React/Babel 运行时未加载，请检查 /vendor/ 资源。");
        }
        var entryMod = requireModule("", "./" + entryPath);
        var Comp = entryMod.default || entryMod.App || Object.values(entryMod)[0];
        if (!Comp) throw new Error("入口文件 " + entryPath + " 未导出 React 组件。");
        var rootEl = document.getElementById("root");
        var root = window.ReactDOM.createRoot(rootEl);
        root.render(window.React.createElement(Comp));
        try {
          window.parent.postMessage({ type: "preview-ready" }, "*");
        } catch (e) {}
      } catch (err) {
        reportError(err);
      }
    })();
  </script>
</body>
</html>`;
}
