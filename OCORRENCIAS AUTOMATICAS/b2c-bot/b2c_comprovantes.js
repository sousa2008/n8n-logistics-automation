// =========================================================================
// MÓDULOS E IMPORTAÇÕES DO PROGRAMA
// =========================================================================
const { chromium } = require('playwright-core'); //Importa o google chrome para uso atraves de uma biblioteca
const fs = require('fs'); // Módulo de mexer com files
const path = require('path'); // Módulo de mexer com caminhos

function carregarEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const linhas = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const linha of linhas) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const idx = limpa.indexOf('=');
    if (idx === -1) continue;
    const chave = limpa.slice(0, idx).trim();
    let valor = limpa.slice(idx + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    if (!process.env[chave]) {
      process.env[chave] = valor;
    }
  }
}

carregarEnv();

// =========================================================================
// ÁREA DE CONFIGURAÇÃO (via arquivo .env na mesma pasta)
// =========================================================================
const B2C_LOGIN_URL = process.env.B2C_LOGIN_URL || 'URL_LOGIN_B2C_AQUI';
const B2C_USER = process.env.B2C_USER || 'USUARIO_AQUI';
const B2C_PASS = process.env.B2C_PASS || 'SENHA_AQUI';
const PASTA_SAIDA = process.env.PASTA_SAIDA || 'L:\\';

// true = roda 100% invisível em segundo plano
const HEADLESS = String(process.env.HEADLESS || 'true').toLowerCase() === 'true';
// =========================================================================

// Guarda o endereço CSS do botão "Pesquisar Nr" em uma variável para não precisarmos repetir
const SELETOR_BTN_PESQUISAR_NR = 'input[value*="Pesquisar Nr" i]:visible, button:has-text("Pesquisar Nr"):visible';

// =========================================================================
// FUNÇÕES ASSINCRONAS
// =========================================================================
// utiliza o await em todo momento, garantindo que o node espere o processo executar antes de prosseguir

async function abrirTelaConsultaPeloMenu(page) {
  // Navega pela pagina 
  const menuDificuldade = page.locator('a:has-text("Dificuldade Entrega")').first();  // localiza na página o primeiro link que tenha dificuldade de entrega
  await menuDificuldade.waitFor({ state: 'visible', timeout: 15000 }); //Espera ficar visivel
  await menuDificuldade.hover();  // Hover mexe o mouse até lá 
  await page.waitForTimeout(400);

  //Procura o botão de consulta e clica
  const linkConsulta = page.locator('a').filter({ hasText: /^Consulta$/i }).first();     
  await linkConsulta.click({ timeout: 10000 });

  const btnPesquisarNr = page.locator(SELETOR_BTN_PESQUISAR_NR).first();
  await btnPesquisarNr.waitFor({ state: 'visible', timeout: 15000 });
}

async function garantirLoginENavegar(page) {
  await page.goto(B2C_LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 25000 }); // Liralmente 'ESPERE A PAGINA IR ATÉ A URL DO LOGIN'

  const campoSenha = page.locator('input[type="password"]:visible').first();  //Acha o campo de de senha 
  await campoSenha.waitFor({ state: 'visible', timeout: 15000 });

  const campoUsuario = page.locator('input[type="text"]:visible, input[type="email"]:visible').first(); //Acha o campo de de usuario 
  await campoUsuario.fill(B2C_USER);    //Preenche senha e usuario
  await campoSenha.fill(B2C_PASS);

  const botaoEntrar = page.locator(       //Localiza e clica em entrar
    'input[value*="Log In" i]:visible, button:has-text("Log In"):visible, input[type="submit"]:visible'
  ).first();
  await botaoEntrar.click();

  // Chama a função que move pelo painel inicial, uma vez que o login ta feito
  await page.locator('a:has-text("Dificuldade Entrega")').first().waitFor({ state: 'visible', timeout: 20000 });
  await abrirTelaConsultaPeloMenu(page);
}

async function fecharModalSeExistir(page, urlConsulta) {
  const overlay = page.locator(
    '#MainContent_PopupMsg_PopupMsg_backgroundElement, .modalBackground'
  ).first();

  const visivel = await overlay.isVisible().catch(() => false);
  if (!visivel) return;

  // 1. Tenta fechar pelo botão OK / Fechar do próprio PopupMsg
  const btnFechar = page.locator(
    '[id*="PopupMsg" i] input[type="submit"]:visible, ' +
    '[id*="PopupMsg" i] input[type="button"]:visible, ' +
    '[id*="PopupMsg" i] input[type="image"]:visible, ' +
    '[id*="PopupMsg" i] button:visible, ' +
    '[id*="PopupMsg" i] a:visible, ' +
    'input[value="OK" i]:visible, ' +
    'input[value="Fechar" i]:visible, ' +
    'button:has-text("OK"):visible'
  ).first();

  if (await btnFechar.count() > 0) {
    await btnFechar.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(400);
  }

  // 2. Se a película continuar na tela, faz GET limpo na URL da consulta (sem reenviar POST)
  if (await overlay.isVisible().catch(() => false)) {
    if (urlConsulta) {
      await page.goto(urlConsulta, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    }
    const btnPesquisarNr = page.locator(SELETOR_BTN_PESQUISAR_NR).first();
    if (!(await btnPesquisarNr.isVisible().catch(() => false))) {
      await abrirTelaConsultaPeloMenu(page).catch(() => {});
    }
  }
}


function extrairSolucoesDetalhesNotas(textoBody) {
  // Função que limpa os campos desnecessarios do PDF
  const idxDetalhes = textoBody.search(/Detalhes\s+das\s+Notas/i);
  const blocoNotas = idxDetalhes !== -1 ? textoBody.slice(idxDetalhes) : textoBody;

  const matches = Array.from(
    blocoNotas.matchAll(/Solu[çc][ãa]o\s*:\s*([\s\S]*?)(?=Motivo\s+Recusa\s*:|Status\s+NF\s*:|$)/gi)
  );

  return matches
    .map(m => m[1].replace(/\s+/g, ' ').trim().toUpperCase())
    .filter(Boolean);
}

function normalizarTexto(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function isEstadiaPagamentoAutorizado(textoCompleto) {
  // 1. Checa a ÚLTIMA transição de "Solução - Estadias" no Log Ocorrência
  // (":?" cobre tanto "Estadias **" quanto "Estadias: **")
  const matchesLog = Array.from(
    textoCompleto.matchAll(/Solu[çc][ãa]o\s*-\s*Estadias\s*:?[\s\S]{0,150}?Atual\s*:\s*\[\s*([^\]]+?)\s*\]/gi),
    m => normalizarTexto(m[1])
  );

  if (matchesLog.length > 0) {
    return matchesLog[matchesLog.length - 1] === 'PAGAMENTO AUTORIZADO';
  }

  // 2. Fallback: campo de topo "Estadia: AUTORIZADO" (presente no DESLOCAMENTO VAZIO)
  const matchTopo = textoCompleto.match(/\bEstadia\s*:\s*([^\r\n]+)/i);
  if (matchTopo) {
    return normalizarTexto(matchTopo[1]).startsWith('AUTORIZADO');
  }

  return false;
}


// =========================================================================
// EXECUÇÃO DO PROGRAMA
// =========================================================================


async function main() {
  const payloadBase64 = process.argv[2];  //Guarda o que veio do terminal. O indice 2 é o conteudo 
  if (!payloadBase64) {
    console.log(JSON.stringify([]));   
    return;
  }

  const fila = JSON.parse(Buffer.from(payloadBase64, 'base64').toString('utf8'));  // Transforma em objeto javascript
  if (!Array.isArray(fila) || fila.length === 0) {
    console.log(JSON.stringify([])); 
    return;
  }

  //Abre o google  através do executavel guardado no windows
  const browser = await chromium.launch({ channel: 'chrome', headless: HEADLESS });
  //Cria uma nova janela 
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const resultados = [];

  try {
    await garantirLoginENavegar(page);    // Espera logar
    const urlConsulta = page.url();


    // Pega os dados de cada um dos pdfs vindo do n8n 
    for (const item of fila) {
      const oc = String(item.numeroOC || '').trim();      
      const numNota = String(item.numNota || '').trim();
      const nomeArquivoFinal = `${oc} ${numNota}.pdf`;
      const caminhoFinal = path.join(PASTA_SAIDA, nomeArquivoFinal);   //Junta o caminho da pasta com o nome do arquivo, podendo dessa forma salvar

      if (!oc) {    //Valida para ver se tem oc
        resultados.push({ ...item, statusB2C: 'sem_oc' });
        continue;
      }

      if (fs.existsSync(caminhoFinal)) {      // Procura de o caminho já exisita (vendo se o comprovante ja estava salvo)
        resultados.push({ ...item, statusB2C: 'ja_existia', arquivoSalvo: nomeArquivoFinal });
        continue;
      }

      let abaDetalhe = null;

      try {  //TRY de proteção para cada OC, caso uma de erro
        await fecharModalSeExistir(page, urlConsulta);
        const btnPesquisarNr = page.locator(SELETOR_BTN_PESQUISAR_NR).first();
        if (!(await btnPesquisarNr.isVisible())) {    // Caso não ache o botão, ele volta para o menu, podendo refazer o caminhoS
          await abrirTelaConsultaPeloMenu(page);
        }

        const radioOc = page.getByLabel(/Nr\s*Ocorr[eê]ncia/i).first();     // Botão de pesquisar por ocorrencia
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

        const textoBody = await paginaAlvo.evaluate(() => {
            const base = document.body.innerText || '';
            const textareas = Array.from(document.querySelectorAll('textarea'))
              .map(el => el.value || '')
              .filter(Boolean)
              .join('\n');
            return textareas ? `${base}\n${textareas}` : base;
          });

        const textoUpper = textoBody.toUpperCase();

        if (!paginaAlvo.url().includes('Consulta_Detail.aspx') && !textoUpper.includes(oc)) {
          resultados.push({ ...item, statusB2C: 'nao_encontrado_no_b2c' });
          continue;
        }

        // Trava exclusiva para DESCARGA: exige Solução === "PAGAMENTO AUTORIZADO" (rejeita "AGUARD. RECIBO")
        if (item.validarAutorizacao) {
          const solucoesNotas = extrairSolucoesDetalhesNotas(textoBody)
            .map(normalizarTexto);
          const tipoEvento = normalizarTexto(item.tipoEvento);

          let autorizado = false;
          let detalheStatus = solucoesNotas.join(' | ') || 'NÃO AUTORIZADO';

          if (tipoEvento === 'DESCARGA') {
            autorizado = solucoesNotas.some(s => s === 'PAGAMENTO AUTORIZADO');
          } else if (tipoEvento === 'ESTADIA') {
            const temEstadia = solucoesNotas.some(s => s.includes('ESTADIA'));
            const pagtoAutorizado = isEstadiaPagamentoAutorizado(textoBody);
            autorizado = temEstadia && pagtoAutorizado;
            detalheStatus = `${detalheStatus} | PAGTO_ESTADIA: ${pagtoAutorizado ? 'AUTORIZADO' : 'PENDENTE'}`;
          } else if (tipoEvento.startsWith('DESLOCAMENTO')) {
            const ehRetornoSemCusto = solucoesNotas.some(s => s.includes('RETORNO SEM CUSTO'));
            const pagtoAutorizado = isEstadiaPagamentoAutorizado(textoBody);
            autorizado = ehRetornoSemCusto && pagtoAutorizado;
            detalheStatus = `${detalheStatus} | PAGTO_ESTADIA: ${pagtoAutorizado ? 'AUTORIZADO' : 'PENDENTE'}`;
          } else {
            autorizado = solucoesNotas.some(s => s === 'PAGAMENTO AUTORIZADO');
          }

          if (!autorizado) {
            resultados.push({
              ...item,
              statusB2C: 'aguardando_autorizacao',
              statusDescargaAtual: detalheStatus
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
    await browser.close();  // Fecha tudo quando todo o processo já ocorreu
  }

  console.log(JSON.stringify(resultados)); //Envia o resultado para o n8n 
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
