/**
 * Helper IA para análisis de fallos y sugerencias de selectores usando Ollama (llama3.2).
 * Requisitos:
 * - Ollama corriendo en http://localhost:11434
 * - Modelo instalado: llama3.2
 *
 * Node.js v18+ (incluye fetch).
 */

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

/**
 * Hace una llamada a Ollama /api/generate con timeout.
 * @param {string} prompt
 * @param {{timeoutMs?: number}} [opts]
 * @returns {Promise<string>} Respuesta de texto del modelo
 */
async function callOllama(prompt, opts = {}) {
  const timeoutMs = Number(opts.timeoutMs ?? 120_000); // 2 minutos


  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        stream: false
      })
    });

    if (!res.ok) {
      const body = await safeReadText(res);
      throw new Error(`Ollama HTTP ${res.status} ${res.statusText}. Body: ${body}`);
    }

    /** @type {{response?: string}} */
    const data = await res.json();
    if (!data?.response) {
      throw new Error('Ollama response vacío o inválido.');
    }

    return String(data.response).trim();
  } catch (err) {
    // Normaliza errores (incluye AbortError)
    const msg = err?.name === 'AbortError'
      ? `Timeout llamando a Ollama (${timeoutMs}ms).`
      : (err?.message || String(err));

    throw new Error(msg);
  } finally {
    clearTimeout(t);
  }
}

/**
 * Lee texto de forma segura (por si el body no es JSON).
 * @param {Response} res
 * @returns {Promise<string>}
 */
async function safeReadText(res) {
  try {
    return (await res.text())?.slice(0, 1000) || '';
  } catch {
    return '';
  }
}

/**
 * Intenta extraer un JSON de un texto (por si Ollama lo envuelve con texto extra).
 * @param {string} text
 * @returns {any|null}
 */
function tryParseJsonFromText(text) {
  try {
    // 1) Intento directo
    return JSON.parse(text);
  } catch {
    // 2) Intento: extraer el primer bloque JSON {...} o [...]
    const match = text.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (!match) return null;
    try {
      return JSON.parse(match[1]);
    } catch {
      return null;
    }
  }
}

/**
 * analizarError(testCode, errorMessage)
 * - Recibe el código del test y el error
 * - Pide a Ollama explicación + sugerencia
 *
 * @param {string} testCode
 * @param {string} errorMessage
 * @returns {Promise<{explanation: string, suggestion: string, raw?: string, ok: boolean, error?: string}>}
 */
async function analizarError(testCode, errorMessage) {
  // Validaciones mínimas
  if (!testCode || !errorMessage) {
    return {
      ok: false,
      explanation: '',
      suggestion: '',
      error: 'Parámetros inválidos: testCode y errorMessage son requeridos.'
    };
  }

  const prompt = `
Eres un experto en QA Automation con Playwright.
Analiza el fallo y responde SOLO en JSON con este formato:
{
  "explanation": "explicación clara del error",
  "suggestion": "pasos concretos para arreglarlo (1-3 acciones)"
}

Contexto:
- Framework: Playwright (@playwright/test)
- Objetivo: arreglar el test con la solución más robusta posible

TEST CODE:
---
${testCode}
---

ERROR MESSAGE:
---
${errorMessage}
---
`.trim();

  try {
    const raw = await callOllama(prompt);
    const parsed = tryParseJsonFromText(raw);

    if (parsed?.explanation && parsed?.suggestion) {
      return {
        ok: true,
        explanation: String(parsed.explanation),
        suggestion: String(parsed.suggestion),
        raw
      };
    }

    // Fallback: si no devolvió JSON bien formado
    return {
      ok: true,
      explanation: 'Ollama respondió, pero no en JSON estricto. Revisa "raw".',
      suggestion: 'Ajusta el prompt o valida manualmente la sugerencia en "raw".',
      raw
    };
  } catch (err) {
    return {
      ok: false,
      explanation: '',
      suggestion: '',
      error: err?.message || String(err)
    };
  }
}

/**
 * sugerirSelectorAlternativo(selectorOriginal)
 * - Recibe selector que falla
 * - Pide 3 alternativas ordenadas por robustez
 *
 * @param {string} selectorOriginal
 * @returns {Promise<{alternatives: string[], raw?: string, ok: boolean, error?: string}>}
 */
async function sugerirSelectorAlternativo(selectorOriginal) {
  if (!selectorOriginal) {
    return { ok: false, alternatives: [], error: 'selectorOriginal es requerido.' };
  }

  const prompt = `
Eres un experto en selectores robustos para Playwright.
Dado un selector que falla, sugiere EXACTAMENTE 3 alternativas ordenadas por robustez.
Responde SOLO en JSON con este formato:
{
  "alternatives": [
    "selector 1 (más robusto)",
    "selector 2",
    "selector 3"
  ]
}

Reglas:
- Prioriza: getByRole / getByLabel / getByTestId / getByText con exact cuando aplique
- Evita XPaths frágiles
- Si sugieres CSS, que sea específico y estable

Selector original:
${selectorOriginal}
`.trim();

  try {
    const raw = await callOllama(prompt);
    const parsed = tryParseJsonFromText(raw);

    const alts = Array.isArray(parsed?.alternatives) ? parsed.alternatives : [];
    const cleaned = alts
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 3);

    if (cleaned.length === 3) {
      return { ok: true, alternatives: cleaned, raw };
    }

    // Fallback: intentar extraer 3 líneas si no vino JSON
    const lines = raw
      .split('\n')
      .map((l) => l.replace(/^[-*\d.)\s]+/, '').trim())
      .filter(Boolean);

    return {
      ok: true,
      alternatives: lines.slice(0, 3),
      raw
    };
  } catch (err) {
    return { ok: false, alternatives: [], error: err?.message || String(err) };
  }
}

module.exports = {
  analizarError,
  sugerirSelectorAlternativo
};
