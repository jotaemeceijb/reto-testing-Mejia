/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const { analizarError, sugerirSelectorAlternativo } = require('./helpers/ai-helper');

const REPORTES_DIR = path.join(process.cwd(), 'reportes');
const TMP_DIR = path.join(process.cwd(), '.tmp');
const JSON_REPORT_PATH = path.join(TMP_DIR, 'playwright-results.json');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function nowStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function readFileSafe(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function runPlaywrightJson() {
  return new Promise((resolve) => {
    ensureDir(TMP_DIR);

    // En Windows + bash, spawn con shell true ayuda
    const cmd = 'npx';
    const args = ['playwright', 'test', '--reporter=json', `--output=${path.join(TMP_DIR, 'test-results')}`];

    const child = spawn(cmd, args, {
      stdio: 'inherit',
      shell: true,
      env: process.env
    });

    child.on('close', (code) => resolve(code));
  });
}

/**
 * Playwright JSON reporter devuelve estructura con "suites".
 * Vamos a extraer todos los tests y quedarnos con los que tengan status === 'failed'.
 */
function extractFailedTests(jsonReport) {
  const failed = [];

  function walkSuite(suite) {
    if (!suite) return;

    // tests directos en specs
    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        if (!spec) continue;

        const file = spec.file;
        const titlePathBase = Array.isArray(spec.titlePath) ? spec.titlePath.join(' › ') : '';

        if (Array.isArray(spec.tests)) {
          for (const t of spec.tests) {
            const results = Array.isArray(t.results) ? t.results : [];
            const worst = results.find((r) => r.status === 'failed') || results[0];

            if (worst?.status === 'failed') {
              const err = worst.error || {};
              failed.push({
                file,
                title: (t.titlePath ? t.titlePath.join(' › ') : (titlePathBase ? `${titlePathBase} › ${t.title}` : t.title)),
                errorMessage: err.message || err.stack || JSON.stringify(err, null, 2) || 'Unknown error'
              });
            }
          }
        }
      }
    }

    // suites hijas
    if (Array.isArray(suite.suites)) {
      for (const child of suite.suites) walkSuite(child);
    }
  }

  // JSON puede traer "suites" root
  if (Array.isArray(jsonReport.suites)) {
    for (const s of jsonReport.suites) walkSuite(s);
  }

  return failed;
}

function tryExtractSelectors(errorMessage) {
  // Heurística simple: intenta detectar cosas tipo "#id", ".class", "text=..."
  const selectors = new Set();
  const regexes = [
    /(["'`])(#[-_a-zA-Z0-9:.]+)\1/g,
    /(["'`])(\.[-_a-zA-Z0-9:.]+)\1/g,
    /(getByRole\([^)]+\))/g,
    /(getByText\([^)]+\))/g,
    /(getByLabel\([^)]+\))/g,
    /(locator\([^)]+\))/g
  ];

  for (const rx of regexes) {
    let m;
    while ((m = rx.exec(errorMessage)) !== null) {
      selectors.add(m[2] || m[1]);
      if (selectors.size >= 2) break;
    }
    if (selectors.size >= 2) break;
  }

  return Array.from(selectors);
}

function mdEscape(s) {
  return String(s ?? '').replace(/\r/g, '');
}

async function main() {
  ensureDir(REPORTES_DIR);

  console.log('\n=== AUTO-REPAIR: ejecutando tests (JSON reporter) ===\n');
  const exitCode = await runPlaywrightJson();

  // Playwright JSON reporter imprime el JSON a stdout, pero nosotros lo capturamos desde archivo:
  // Truco: re-ejecutar con redirección sería engorroso cross-shell.
  // Alternativa: si no existe archivo, pedimos al usuario usar: npx playwright test --reporter=json > .tmp/playwright-results.json
  // Pero para hacerlo 100% automático, leemos el reporte desde STDOUT no es trivial con stdio inherit.
  //
  // Para evitar eso, hacemos una segunda corrida silenciosa capturando stdout.
  console.log('\n=== AUTO-REPAIR: generando reporte JSON capturable ===\n');

  const jsonText = await new Promise((resolve) => {
    const child = spawn('npx', ['playwright', 'test', '--reporter=json'], {
      shell: true,
      env: process.env
    });

    let out = '';
    let errOut = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (errOut += d.toString()));

    child.on('close', () => {
      // Si por alguna razón no viene JSON limpio, igual lo intentamos parsear.
      if (!out.trim()) out = errOut;
      resolve(out);
    });
  });

  ensureDir(TMP_DIR);
  fs.writeFileSync(JSON_REPORT_PATH, jsonText, 'utf8');

  let reportJson;
  try {
    reportJson = JSON.parse(jsonText);
  } catch {
    // Intentar extraer bloque JSON
    const match = jsonText.match(/(\{[\s\S]*\})/);
    if (match) reportJson = JSON.parse(match[1]);
    else throw new Error('No se pudo parsear el JSON reporter de Playwright.');
  }

  const failed = extractFailedTests(reportJson);

  const stamp = nowStamp();
  const mdPath = path.join(REPORTES_DIR, `auto-repair-${stamp}.md`);

  let md = `# Auto-Repair Report\n\n`;
  md += `**Fecha:** ${stamp}\n\n`;
  md += `**Exit code (primera corrida):** ${exitCode}\n\n`;
  md += `**Tests fallidos:** ${failed.length}\n\n`;

  if (failed.length === 0) {
    md += `No hay fallos. No se requieren sugerencias.\n`;
    fs.writeFileSync(mdPath, md, 'utf8');
    console.log(`\nReporte generado: ${mdPath}\n`);
    process.exit(0);
  }

  for (const item of failed) {
    const specPath = item.file ? path.join(process.cwd(), 'tests', item.file) : '';
    const testCode = specPath ? readFileSafe(specPath) : '';

    md += `---\n\n`;
    md += `## ${mdEscape(item.title)}\n\n`;
    md += `**Archivo:** \`${mdEscape(item.file)}\`\n\n`;
    md += `### Error original\n\n`;
    md += `\`\`\`\n${mdEscape(item.errorMessage)}\n\`\`\`\n\n`;

    // IA: análisis
    md += `### Análisis IA (Ollama: ${OLLAMA_MODEL || 'llama3.2'})\n\n`;

    const analysis = await analizarError(testCode, item.errorMessage);
    if (!analysis.ok) {
      md += `No se pudo obtener análisis de IA: **${mdEscape(analysis.error)}**\n\n`;
    } else {
      md += `**Explicación:** ${mdEscape(analysis.explanation)}\n\n`;
      md += `**Sugerencia:** ${mdEscape(analysis.suggestion)}\n\n`;
    }

    // Extra: sugerir selectores si detectamos algo que parezca selector
    const candidates = tryExtractSelectors(item.errorMessage);
    if (candidates.length) {
      md += `### Sugerencias de selectores alternativos\n\n`;
      for (const sel of candidates.slice(0, 1)) {
        const alt = await sugerirSelectorAlternativo(sel);
        if (alt.ok && alt.alternatives.length) {
          md += `Selector original: \`${mdEscape(sel)}\`\n\n`;
          md += alt.alternatives.map((a, i) => `${i + 1}. \`${mdEscape(a)}\``).join('\n');
          md += `\n\n`;
        }
      }
    }

    // Código del test (para contexto)
    if (testCode) {
      md += `### Código del spec (contexto)\n\n`;
      md += `\`\`\`js\n${mdEscape(testCode)}\n\`\`\`\n\n`;
    }
  }

  fs.writeFileSync(mdPath, md, 'utf8');
  console.log(`\nReporte generado: ${mdPath}\n`);
  console.log(`Tip: abre el HTML report con: npx playwright show-report reportes\n`);

  // No forzamos exitCode != 0 para que el script "termine bien" aunque haya fallos
  process.exit(0);
}

main().catch((e) => {
  console.error('\nAUTO-REPAIR falló:', e?.message || e);
  process.exit(1);
});
