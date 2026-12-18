// =========================================================================
// ROBÔ PLAYWRIGHT - EXTRAÇÃO DE ANEXOS DE EVENTO (ONE NETWORK / BLUE YONDER)
// =========================================================================
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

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

const ONENETWORK_URL = process.env.ONENETWORK_URL || 'https://SEU_SUBDOMINIO.onenetwork.com/oms/base/home.action';
const ONENETWORK_USER = process.env.ONENETWORK_USER || 'USUARIO_AQUI';
const ONENETWORK_PASS = process.env.ONENETWORK_PASS || 'SENHA_AQUI';
const PASTA_TEMP = process.env.PASTA_TEMP || path.join(__dirname, 'temp_canhotos');
const HEADLESS = String(process.env.HEADLESS || 'false').toLowerCase() === 'true';
const ONENETWORK_SUBREDE = (process.env.ONENETWORK_SUBREDE || '').trim();

function logPasso(msg) {
  console.error(`[BOT] ${msg}`);
}

async function salvarPrintDebug(page, nome = 'debug_erro.png') {
  try {
    fs.mkdirSync(PASTA_TEMP, { recursive: true });
    await page.screenshot({ path: path.join(PASTA_TEMP, nome), fullPage: false });
  } catch (_) {}
}

async function garantirLogin(page) {
  logPasso('Abrindo portal One Network...');
  await page.goto(ONENETWORK_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1500);

  const campoSenha = page.locator('input[type="password"]:visible').first();
  if (await campoSenha.count() > 0) {
    logPasso('Preenchendo login...');
    const campoUsuario = page.locator('#input-username:visible, input[type="text"]:visible, input[type="email"]:visible').first();
    await campoUsuario.fill(ONENETWORK_USER);
    await campoSenha.fill(ONENETWORK_PASS);

    const btnEntrar = page.getByRole('button', { name: /Entrar|Sign In|Log In/i }).first();
    await btnEntrar.click();

    await Promise.race([
      campoSenha.waitFor({ state: 'hidden', timeout: 25000 }).catch(() => {}),
      page.locator('text=/Selecione sua sub-rede/i').first().waitFor({ state: 'visible', timeout: 25000 }).catch(() => {})
    ]);
    await page.waitForTimeout(1500);
  }

  const telaSubrede = page.locator('text=/Selecione sua sub-rede/i').first();
  if (await telaSubrede.isVisible().catch(() => false)) {
    logPasso('Tratando tela de sub-rede...');
    if (ONENETWORK_SUBREDE) {
      const escapado = ONENETWORK_SUBREDE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const linhaSubrede = page.locator('tr, li, div').filter({
        hasText: new RegExp(`^\\s*${escapado}\\s*$`, 'i')
      }).last();
      const btnSelecionar = linhaSubrede.locator('..').locator('button, a, input[type="button"]').first();
      if (await btnSelecionar.count() > 0) {
        await btnSelecionar.click();
        await page.waitForLoadState('domcontentloaded', { timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(3000);
      }
    } else {
      await page.goto(ONENETWORK_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForTimeout(3000);
    }
  }

  const mfe = page.frameLocator('#mfe');
  const btnLupa = mfe.locator('span:nth-child(3) > [class*="SidebarButton__container"]').first();
  await btnLupa.waitFor({ state: 'visible', timeout: 45000 });
  logPasso('Neo Desktop carregado.');
}

async function pesquisarDT(page, dt) {
  logPasso(`Pesquisando DT ${dt}...`);
  const mfe = page.frameLocator('#mfe');
  const campoProcurar = mfe.getByRole('textbox', { name: 'Procurar' }).first();

  const boxCampo = await campoProcurar.boundingBox({ timeout: 500 }).catch(() => null);
  if (!boxCampo || boxCampo.x < 40) {
    const btnLupa = mfe.locator('span:nth-child(3) > [class*="SidebarButton__container"]').first();
    await btnLupa.click();
    await campoProcurar.waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(400);
  }

  await campoProcurar.click();
  await campoProcurar.fill('');
  await campoProcurar.fill(String(dt));

  const btnProcurar = mfe.getByRole('button', { name: 'Procurar' }).first();
  await btnProcurar.click();

  const iframeRemessasEl = mfe.locator(`iframe[title*="${dt} - Remessas"]`).first();
  await iframeRemessasEl.waitFor({ state: 'visible', timeout: 25000 });
  await page.waitForTimeout(1000);

  return mfe.frameLocator(`iframe[title*="${dt} - Remessas"]`).first();
}

async function coletarRemessasFilhas(frameRemessas, dt) {
  const linhasGrid = frameRemessas.locator('.x-grid3-row');
  const totalLinhas = await linhasGrid.count();
  const encontradas = [];

  for (let r = 0; r < totalLinhas; r++) {
    const tr = linhasGrid.nth(r);
    if ((await tr.locator('.x-grid3-tree-button').count()) > 0) continue;

    const textoCompletoLinha = (await tr.innerText().catch(() => '')).trim();
    const celulaColunaRemessa = tr.locator('.x-grid3-col-Undefined\\$ShipmentNumber').first();
    let remessa = '';

    if ((await celulaColunaRemessa.count()) > 0) {
      const txtCelula = (await celulaColunaRemessa.innerText().catch(() => '')).trim();
      const matchCelula = txtCelula.match(/\b\d{9,11}\b/);
      if (matchCelula && matchCelula[0] !== String(dt)) {
        remessa = matchCelula[0];
      }
    }

    if (!remessa) {
      const numeros = textoCompletoLinha.match(/\b\d{9,11}\b/g) || [];
      remessa = numeros.find(n => n !== String(dt)) || '';
    }

    if (remessa) {
      const celulaRemessa = (await celulaColunaRemessa.count()) > 0
        ? celulaColunaRemessa
        : tr.getByRole('cell', { name: remessa }).first();

      encontradas.push({
        locator: tr,
        celulaRemessa,
        remessa
      });
    }
  }

  return encontradas;
}

async function verificarRemessaDireta(page, frameRemessas, dt) {
  const semRegistros = await frameRemessas.locator('text=/Sem registros/i').isVisible().catch(() => false);
  if (semRegistros) {
    return { tipo: 'sem_anexo', remessas: [] };
  }

  const treeBtn = frameRemessas.locator('.x-grid3-tree-button').first();
  if ((await treeBtn.count()) > 0) {
    const limite = Date.now() + 8000;
    while (Date.now() < limite) {
      await treeBtn.click({ force: true, timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(900);
      const filhas = await coletarRemessasFilhas(frameRemessas, dt);
      if (filhas.length > 0) {
        if (filhas.length === 1) {
          return { tipo: 'unica', remessas: filhas };
        }
        return { tipo: 'dt_arvore', remessas: filhas };
      }
    }
    return { tipo: 'dt_arvore', remessas: [] };
  }

  const encontradas = await coletarRemessasFilhas(frameRemessas, dt);
  if (encontradas.length === 0) return { tipo: 'sem_anexo', remessas: [] };
  if (encontradas.length > 1) return { tipo: 'dt_arvore', remessas: encontradas };
  return { tipo: 'unica', remessas: encontradas };
}

async function baixarAnexosDaLinha(page, frameRemessas, remessaObj, dt, nf, pastaSaida) {
  const { remessa: remessaNumero, celulaRemessa } = remessaObj;
  logPasso(`Abrindo menu da remessa ${remessaNumero} (NF ${nf})...`);

  const linkAnexos = frameRemessas.getByRole('link', { name: /Adicionar\/remover anexos/i }).first();

  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(200);

  await celulaRemessa.scrollIntoViewIfNeeded().catch(() => {});
  await celulaRemessa.hover().catch(() => {});
  await page.waitForTimeout(300);

  const marcador = celulaRemessa.locator('.cell-context-marker').first();
  if ((await marcador.count()) > 0) {
    await marcador.click({ force: true });
    await page.waitForTimeout(500);
  }

  if (!(await linkAnexos.isVisible().catch(() => false))) {
    const box = await celulaRemessa.boundingBox().catch(() => null);
    if (box && box.width > 20) {
      await celulaRemessa.click({ position: { x: Math.max(box.width - 10, 5), y: box.height / 2 } });
    } else {
      await celulaRemessa.click({ force: true });
    }
    await page.waitForTimeout(500);
  }

  await linkAnexos.waitFor({ state: 'attached', timeout: 8000 });
  await linkAnexos.click({ force: true });
  await page.waitForTimeout(1000);

  const janelaModal = frameRemessas.locator('.x-window:visible').last();
  await janelaModal.waitFor({ state: 'visible', timeout: 12000 });

  await janelaModal.locator('.x-grid3-row').first().waitFor({ state: 'attached', timeout: 4000 }).catch(() => {});

  const tituloEvento = janelaModal.locator('text=/ANEXOS DE EVENTO/i').last();
  const temTituloEvento = await tituloEvento.isVisible().catch(() => false);
  const boxTitulo = temTituloEvento ? await tituloEvento.boundingBox().catch(() => null) : null;

  const todosLinks = janelaModal.locator('.x-grid3-row a');
  const totalLinks = await todosLinks.count();
  const linksParaBaixar = [];
  const nomesPdfPortal = [];

  for (let idx = 0; idx < totalLinks; idx++) {
    const candidato = todosLinks.nth(idx);
    const txt = (await candidato.innerText().catch(() => '')).trim();

    // Ignora qualquer PDF (como POD1234.pdf) para nunca clicar,
    // mas guarda na lista de aviso se o nome contiver "RETORNO"
    if (/\.pdf\b/i.test(txt) || (/retorno/i.test(txt) && !/\.(jpe?g|png|webp)\b/i.test(txt))) {
      if (/retorno/i.test(txt)) {
        nomesPdfPortal.push(txt);
      }
      continue;
    }

    if (boxTitulo) {
      const boxLink = await candidato.boundingBox().catch(() => null);
      if (boxLink && boxLink.y > boxTitulo.y) {
        linksParaBaixar.push(candidato);
      }
    } else if (/\.(jpe?g|png|webp)|WhatsApp|IMG|image|foto|canhoto/i.test(txt)) {
      linksParaBaixar.push(candidato);
    }
  }


  const qtdAnexos = linksParaBaixar.length;
  logPasso(`Anexos de evento (imagem) na remessa ${remessaNumero}: ${qtdAnexos} | PDFs detectados: ${nomesPdfPortal.length}`);
  const arquivosBaixados = [];

  for (let i = 0; i < qtdAnexos; i++) {
    const link = linksParaBaixar[i];
    const nomeOriginal = (await link.innerText().catch(() => '')).trim() || `anexo_${i + 1}.jpg`;

    const downloadPromise = page.waitForEvent('download', { timeout: 25000 });
    await link.click({ force: true });
    const download = await downloadPromise;

    const nomeTemp = `${dt}_${nf}_${i + 1}.jpg`;
    const caminhoTemp = path.join(pastaSaida, nomeTemp);
    await download.saveAs(caminhoTemp);
    logPasso(`Arquivo salvo em: ${caminhoTemp}`);

    arquivosBaixados.push({
      caminhoTemp,
      nomeTemp,
      nomeOriginalPortal: nomeOriginal
    });

    await page.waitForTimeout(400);
  }

  const btnFechar = janelaModal.locator('button:has-text("Fechar"), a:has-text("Fechar"), .x-tool-close').first();
  if ((await btnFechar.count()) > 0) {
    await btnFechar.click({ force: true });
    await janelaModal.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
  } else {
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(400);
  }

  return {
    arquivos: arquivosBaixados,
    nomesPdfPortal
  };
}

async function main() {
  let filaDTs = [];

  if (process.argv[2] === '--teste') {
    const dtTeste = process.argv[3] || '00000000';
    filaDTs = [{ dt: dtTeste, notas: [{ rowNumber: 999, nf: 'TESTE' }] }];
  } else if (process.argv[2] === '--b64file') {
    const caminhoArquivo = process.argv[3];
    if (!caminhoArquivo || !fs.existsSync(caminhoArquivo)) {
      console.log(JSON.stringify([]));
      return;
    }
    const b64 = fs.readFileSync(caminhoArquivo, 'utf8').replace(/\s+/g, '');
    const parsed = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    filaDTs = Array.isArray(parsed) ? parsed : (parsed.payload || []);
  } else {
    const payloadBase64 = process.argv[2];
    if (!payloadBase64) {
      console.log(JSON.stringify([]));
      return;
    }
    const parsed = JSON.parse(Buffer.from(payloadBase64, 'base64').toString('utf8'));
    filaDTs = Array.isArray(parsed) ? parsed : (parsed.payload || []);
  }

  if (!Array.isArray(filaDTs) || filaDTs.length === 0) {
    console.log(JSON.stringify([]));
    return;
  }

  fs.mkdirSync(PASTA_TEMP, { recursive: true });

  const browser = await chromium.launch({ channel: 'chrome', headless: HEADLESS });
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    acceptDownloads: true
  });
  const page = await context.newPage();

  const saida = [];

  try {
    await garantirLogin(page);

    for (const grupoDT of filaDTs) {
      const dt = String(grupoDT.dt || '').trim();
      const notas = Array.isArray(grupoDT.notas) ? grupoDT.notas : [];
      if (!dt || notas.length === 0) continue;

      const nota = notas[0];

      try {
        const frameRemessas = await pesquisarDT(page, dt);
        await frameRemessas.locator('.x-grid3-row').first().waitFor({ state: 'visible', timeout: 15000 });

        const infoRemessa = await verificarRemessaDireta(page, frameRemessas, dt);

        if (infoRemessa.tipo !== 'unica') {
          logPasso(`DT ${dt} ignorada (${infoRemessa.tipo}).`);
          saida.push({
            ...nota,
            dt,
            statusPortal: infoRemessa.tipo,
            arquivos: []
          });
          continue;
        }

        const remessaObj = infoRemessa.remessas[0];
        const resultadoModal = await baixarAnexosDaLinha(
          page,
          frameRemessas,
          remessaObj,
          dt,
          nota.nf,
          PASTA_TEMP
        );

        let statusPortal = 'sem_anexo';
        if (resultadoModal.arquivos.length > 0) {
          statusPortal = 'anexos_baixados';
        } else if (resultadoModal.nomesPdfPortal.length > 0) {
          statusPortal = 'pdf_no_portal';
        }

        saida.push({
          ...nota,
          dt,
          remessaOneNetwork: remessaObj.remessa,
          statusPortal,
          arquivos: resultadoModal.arquivos,
          nomesPdfPortal: resultadoModal.nomesPdfPortal
        });
      } catch (errDt) {
        logPasso(`Erro na DT ${dt}: ${errDt.message}`);
        await salvarPrintDebug(page, `debug_dt_${dt}.png`);
        saida.push({
          ...nota,
          dt,
          statusPortal: 'erro_dt',
          detalhe: errDt.message,
          arquivos: []
        });
      }
    }
  } catch (errGeral) {
    await salvarPrintDebug(page, 'debug_login_ou_geral.png');
    throw errGeral;
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify(saida));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
