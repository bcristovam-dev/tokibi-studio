import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const rootDir = new URL("../", import.meta.url);
const changelogHeading = /^## \[([^\]\r\n]+)\] - ([^\r\n]+?)[ \t]*(?=\r?$)/m;
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const levels = ["major", "minor", "patch"];

function readFile(name) {
  const path = fileURLToPath(new URL(name, rootDir));
  return { path, content: readFileSync(path, "utf8") };
}

/** Lê os três arquivos de versão e recusa divergências antes de qualquer gravação. */
function readState() {
  const [manifest, lock, changelog] = ["package.json", "package-lock.json", "CHANGELOG.md"].map(
    readFile,
  );
  const { version } = JSON.parse(manifest.content);
  const lockData = JSON.parse(lock.content);
  const latest = changelog.content.match(changelogHeading);
  if (!stableVersion.test(version ?? "")) throw new Error("Versão inválida em package.json.");
  if (!/^(Em desenvolvimento|\d{4}-\d{2}-\d{2})$/.test(latest?.[2] ?? "")) {
    throw new Error(
      "A primeira seção do CHANGELOG.md precisa estar Em desenvolvimento ou ter a data da release.",
    );
  }

  const mismatches = [
    ["package-lock.json", lockData.version],
    ["package-lock.json (raiz)", lockData.packages?.[""]?.version],
    ["CHANGELOG.md", latest[1]],
  ].filter(([, value]) => value !== version);
  if (mismatches.length > 0) {
    const list = mismatches.map(([name, value]) => `${name} (${value ?? "ausente"})`).join(", ");
    throw new Error(`Esperado ${version}, conforme package.json. Divergências: ${list}.`);
  }
  return { manifest, lock, changelog, version, latest };
}

/**
 * Prepara todos os arquivos temporários antes de trocar o primeiro original.
 * @param {{ path: string, next: string }[]} files Caminho e conteúdo novo de cada arquivo.
 */
function replaceFiles(files) {
  const staged = files.map((file) => ({ ...file, temporary: `${file.path}.version.tmp` }));
  for (const file of staged) writeFileSync(file.temporary, file.next);
  for (const file of staged) renameSync(file.temporary, file.path);
}

/**
 * Avança a versão e abre a seção correspondente no changelog.
 * @param {string} level Parte da versão: patch, minor ou major.
 * @param {string} summary Resumo de uma linha, em linguagem de quem usa o produto.
 */
function bump(level, summary) {
  const index = levels.indexOf(level);
  if (index === -1 || !summary?.trim() || /[\r\n]/.test(summary)) {
    throw new Error('Use npm run version:bump -- patch|minor|major "Resumo da alteração".');
  }
  const { manifest, lock, changelog, version, latest } = readState();
  const next = version
    .split(".")
    .map(Number)
    .map((value, position) => (position < index ? value : position === index ? value + 1 : 0))
    .join(".");

  const toJson = (file, data) => {
    const eol = file.content.includes("\r\n") ? "\r\n" : "\n";
    return `${JSON.stringify(data, null, 2)}\n`.replaceAll("\n", eol);
  };
  const lockData = { ...JSON.parse(lock.content), version: next };
  lockData.packages[""].version = next;
  const eol = changelog.content.includes("\r\n") ? "\r\n" : "\n";
  const previous =
    latest[2] === "Em desenvolvimento" ? `## [${version}] - Não publicada` : latest[0];

  replaceFiles([
    {
      path: manifest.path,
      next: toJson(manifest, { ...JSON.parse(manifest.content), version: next }),
    },
    { path: lock.path, next: toJson(lock, lockData) },
    {
      path: changelog.path,
      next: changelog.content.replace(changelogHeading, () =>
        [`## [${next}] - Em desenvolvimento`, "", `- ${summary.trim()}`, "", previous].join(eol),
      ),
    },
  ]);
  console.log(`Tokibi Studio ${version} → ${next}. Versões e changelog atualizados.`);
}

try {
  const [command, ...args] = process.argv.slice(2);
  if (command === "check" && args.length === 0) {
    console.log(`Tokibi Studio ${readState().version}. Versões sincronizadas.`);
  } else if (command === "bump" && args.length === 2) {
    bump(...args);
  } else {
    throw new Error(
      'Use npm run version:check ou npm run version:bump -- patch|minor|major "Resumo".',
    );
  }
} catch (error) {
  console.error(`Versão do Tokibi Studio: ${error.message}`);
  process.exitCode = 1;
}
