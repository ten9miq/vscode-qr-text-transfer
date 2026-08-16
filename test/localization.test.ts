import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const repositoryRoot = path.resolve(__dirname, "../..");

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(path.join(repositoryRoot, file), "utf8"),
  ) as Record<string, unknown>;
}

function collectLocalizedKeys(value: unknown, keys: Set<string>): void {
  if (typeof value === "string") {
    const match = /^%([^%]+)%$/.exec(value);
    if (match) {
      keys.add(match[1]);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectLocalizedKeys(item, keys);
    }
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) {
      collectLocalizedKeys(item, keys);
    }
  }
}

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{([^{}]+)\}/g)]
    .map((match) => match[1])
    .sort();
}

test("manifest localization keys exist in English and Japanese catalogs", () => {
  const manifest = readJson("package.json");
  const english = readJson("package.nls.json");
  const japanese = readJson("package.nls.ja.json");
  const keys = new Set<string>();
  collectLocalizedKeys(manifest, keys);

  assert.ok(keys.size > 0);
  for (const key of keys) {
    assert.equal(typeof english[key], "string", `Missing English key: ${key}`);
    assert.equal(typeof japanese[key], "string", `Missing Japanese key: ${key}`);
  }
  assert.deepEqual(Object.keys(japanese).sort(), Object.keys(english).sort());
});

test("Japanese runtime catalog covers static vscode.l10n messages", () => {
  const japanese = readJson("l10n/bundle.l10n.ja.json");
  const sourceFiles = [
    "src/extension.ts",
    "src/localization.ts",
    "src/webview/encodeView.ts",
  ];
  const messages = new Set<string>();
  const pattern = /vscode\.l10n\.t\(\s*("(?:[^"\\]|\\.)*")/g;

  for (const file of sourceFiles) {
    const source = readFileSync(path.join(repositoryRoot, file), "utf8");
    for (const match of source.matchAll(pattern)) {
      messages.add(JSON.parse(match[1]) as string);
    }
  }

  assert.ok(messages.size > 0);
  for (const message of messages) {
    const translation = japanese[message];
    assert.equal(typeof translation, "string", `Missing Japanese message: ${message}`);
    assert.deepEqual(
      placeholders(translation as string),
      placeholders(message),
      `Placeholder mismatch: ${message}`,
    );
  }
});
