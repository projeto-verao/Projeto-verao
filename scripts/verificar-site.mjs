/**
 * Verificação pós-publicação do Projeto Verão.
 *
 * Confere se o site no ar está servindo uma versão íntegra do app:
 * - a página responde 200;
 * - o pacote principal não contém a chave provisória do Gemini
 *   ("sua_chave_gemini_aqui"), que já quebrou a IA em produção uma vez;
 * - o pacote contém uma chave do Gemini com formato válido (AQ. ou AIza).
 *
 * Uso: node scripts/verificar-site.mjs [url]
 * Sai com código 1 se algo estiver errado.
 */
const base = (process.argv[2] || "https://projeto-verao-3a6a1.web.app").replace(/\/$/, "");

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

const res = await fetch(`${base}/`);
if (!res.ok) fail(`Página inicial respondeu HTTP ${res.status}`);
const html = await res.text();

const match = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
if (!match) fail("Não encontrei o pacote principal (assets/index-*.js) na página.");
console.log(`✓ Página no ar; pacote principal: ${match[0]}`);

const jsRes = await fetch(`${base}/${match[0]}`);
if (!jsRes.ok) fail(`Pacote principal respondeu HTTP ${jsRes.status}`);
const js = await jsRes.text();

if (js.includes("sua_chave_gemini_aqui")) {
  fail("O pacote publicado contém a chave provisória do Gemini — a IA está quebrada em produção.");
}
console.log("✓ Nenhuma chave provisória no pacote.");

if (!/AQ\.[A-Za-z0-9_-]{10,}|AIza[A-Za-z0-9_-]{10,}/.test(js)) {
  fail("Não encontrei nenhuma chave do Gemini com formato válido no pacote.");
}
console.log("✓ Chave do Gemini presente no pacote.");

console.log("Site verificado com sucesso.");
