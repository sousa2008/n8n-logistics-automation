// =========================================================================
// MÓDULOS E IMPORTAÇÕES DO PROGRAMA
// =========================================================================
const { chromium } = require('playwright-core'); // Importa o Google Chrome através do Playwright
const fs = require('fs'); // Módulo para manipulação de arquivos
const path = require('path'); // Módulo para montagem de caminhos

// =========================================================================
// ÁREA PARA CONFIGURAR MANUALMENTE
// =========================================================================
const B2C_LOGIN_URL = 'https://portal-b2c.exemplo.com.br/Login.aspx';
const B2C_USER = 'USUARIO AQUI';
const B2C_PASS = 'SENHA AQUI';
const PASTA_SAIDA = 'L:\\';

// true = roda 100% invisível em segundo plano
const HEADLESS = true;
// =========================================================================

// Guarda o endereço CSS do botão "Pesquisar Nr" em uma variável para reutilização
const SELETOR_BTN_PESQUISAR_NR = 'input[value*="Pesquisar Nr" i]:visible, button:has-text("Pesquisar Nr"):visible';

// =========================================================================
// FUNÇÕES ASSÍNCRONAS
// =========================================================================
// Utiliza await para garantir que o Node espere cada etapa antes de prosseguir

async function abrirTelaConsultaPeloMenu(page) {
  // Navega pelo menu superior
  const menuDificuldade = page.locator('a:has-text("Dificuldade Entrega")').first();
  await menuDificuldade.waitFor({ state: 'visible', timeout: 15000 });
  await menuDificuldade.hover();
  await page.waitForTimeout(400);

  // Procura o link de Consulta e clica
  const linkConsulta = page.locator('a').filter({ hasText: /^Consulta$/i }).first();
  await linkConsulta.click({ timeout: 10000 });

  const btnPesquisarNr = page.locator(SELETOR_BTN_PESQUISAR_NR).first();
  await btnPesquisarNr.waitFor({ state: 'visible', timeout: 15000 });
}

async function garantirLoginENavegar(page) {
  await page.goto(B2C_LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 25000 });

  const campoSenha = page.locator('input[type="password"]:visible').first();
  await campoSenha.waitFor({ state: 'visible', timeout: 15000 });

  const campoUsuario = page.locator('input[type="text"]:visible, input[type="email"]:visible').first();
  await campoUsuario.fill(B2C_USER);
  await campoSenha.fill(B2C_PASS);

  const botaoEntrar = page.locator(
    'input[value*="Log In" i]:visible, button:has-text("Log In"):visible, input[type="submit"]:visible'
  ).first();
  await botaoEntrar.click();

  // Aguarda o menu do lobby carregar após autenticação e abre a tela de consulta
  await page.locator('a:has-text("Dificuldade Entrega")').first().waitFor({ state: 'visible', timeout: 20000 });
  await abrirTelaConsultaPeloMenu(page);
}

function extrairSolucoesDetalhesNotas(textoBody) {
  // Isola a seção "Detalhes das Notas" e extrai os status de solução
  const idxDetalhes = textoBody.search(/Detalhes\s+das\s+Notas/i);
  const blocoNotas = idxDetalhes !== -1 ? textoBody.slice(idxDetalhes) : textoBody;

  const matches = Array.from(
    blocoNotas.matchAll(/Solu[çc][ãa]o\s*:\s*([\s\S]*?)(?=Motivo\s+Recusa\s*:|Status\s+NF\s*:|$)/gi)
  );

  return matches
    .map(m => m[1].replace(/\s+/g, ' ').trim().toUpperCase())
    .filter(Boolean);
}

// =========================================================================
// EXECUÇÃO DO PROGRAMA
// =========================================================================

async function main() {
  const payloadBase64 = process.argv[2]; // Recebe o payload em Base64 via linha de comando
  if (!payloadBase64) {
    console.log(JSON.stringify([]));
    return;
  }

  const fila = JSON.parse(Buffer.from(payloadBase64, 'base64').toString('utf8'));
  if (!Array.isArray(fila) || fila.length === 0) {
    console.log(JSON.stringify([]));
    return;
  }

  // Abre o Google Chrome instalado no Windows
  const browser = await chromium.launch({ channel: 'chrome', headless: HEADLESS });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const resultados = [];

  try {
    await garantirLoginENavegar(page);

    for (const item of fila) {
      const oc = String(item.numeroOC || '').trim();
      const numNota = String(item.numNota || '').trim();
      const nomeArquivoFinal = `${oc} ${numNota}.pdf`;
      const caminhoFinal = path.join(PASTA_SAIDA, nomeArquivoFinal);

      if (!oc) {
        resultados.push({ ...item, statusB2C: 'sem_oc' });
        continue;
      }

      if (fs.existsSync(caminhoFinal)) {
        resultados.push({ ...item, statusB2C: 'ja_existia', arquivoSalvo: nomeArquivoFinal });
        continue;
      }

      let abaDetalhe = null;

      try {
        const btnPesquisarNr = page.locator(SELETOR_BTN_PESQUISAR_NR).first();
        if (!(await btnPesquisarNr.isVisible())) {
          await abrirTelaConsultaPeloMenu(page);
        }

        const radioOc = page.getByLabel(/Nr\s*Ocorr[eê]ncia/i).first();
        if (await radioOc.count() > 0 && !(await radioOc.isChecked())) {
          await radioOc.check();
          await page.waitForTimeout(400);
        }

        const inputNr = btnPesquisarNr.locator(
          'xpath=preceding::input[not(@type="hidden") and not(@type="radio") and not(@type="checkbox") and not(@type="submit") and not(@type="button") and not(@type="image") and not(@disabled)][1]'
        );
        await inputNr.fill(oc, { timeout: 8000 });

        const popupPromise = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
        await btnPesquisarNr.click({ timeout: 8000 });
        await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(1000);

        let paginaAlvo = await popupPromise;
        if (paginaAlvo) {
          abaDetalhe = paginaAlvo;
          await paginaAlvo.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
        } else {
          paginaAlvo = page;
        }

        if (!paginaAlvo.url().includes('Consulta_Detail.aspx')) {
          const linkDetalhe = paginaAlvo.locator(`a:has-text("${oc}"), tr:has-text("${oc}") a, tr:has-text("${oc}") input[type="image"]`).first();
          if (await linkDetalhe.count() > 0) {
            const popupLink = context.waitForEvent('page', { timeout: 3000 }).catch(() => null);
            await linkDetalhe.click({ timeout: 8000 });
            await paginaAlvo.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
            await paginaAlvo.waitForTimeout(1000);

            const novaAba = await popupLink;
            if (novaAba) {
              abaDetalhe = novaAba;
              paginaAlvo = novaAba;
              await paginaAlvo.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
            }
          }
        }

        const textoBody = await paginaAlvo.locator('body').innerText();
        const textoUpper = textoBody.toUpperCase();

        if (!paginaAlvo.url().includes('Consulta_Detail.aspx') && !textoUpper.includes(oc)) {
          resultados.push({ ...item, statusB2C: 'nao_encontrado_no_b2c' });
          continue;
        }

        // Trava exclusiva para DESCARGA: exige Solução === "PAGAMENTO AUTORIZADO" (rejeita "AGUARD. RECIBO")
        if (item.validarAutorizacao) {
          const solucoesNotas = extrairSolucoesDetalhesNotas(textoBody);
          const autorizadoExato = solucoesNotas.some(s => s === 'PAGAMENTO AUTORIZADO');

          if (!autorizadoExato) {
            resultados.push({
              ...item,
              statusB2C: 'aguardando_autorizacao',
              statusDescargaAtual: solucoesNotas.join(' | ') || 'NÃO AUTORIZADO'
            });
            continue;
          }
        }

        await paginaAlvo.emulateMedia({ media: 'print' });
        await paginaAlvo.pdf({
          path: caminhoFinal,
          format: 'A4',
          printBackground: true,
          margin: { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' }
        });

        resultados.push({
          ...item,
          statusB2C: 'salvo',
          arquivoSalvo: nomeArquivoFinal
        });
      } catch (errItem) {
        resultados.push({
          ...item,
          statusB2C: 'erro_consulta',
          detalheErro: errItem.message
        });
      } finally {
        if (abaDetalhe && !abaDetalhe.isClosed()) {
          await abaDetalhe.close().catch(() => {});
        }
      }
    }
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify(resultados)); // Envia o resultado para o n8n
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
