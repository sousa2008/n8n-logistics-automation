# 📸 CANHOTOS AUTOMÁTICOS (One Network + Gemini AI)

Módulo responsável por localizar fretes sem canhoto na planilha de controle, consultar automaticamente as remessas no portal **One Network (Blue Yonder)** via **Playwright**, baixar os anexos de evento (fotos enviadas pelos motoristas), validar cada imagem com a **Google Gemini API** e organizar os arquivos aprovados ou encaminhá-los para revisão manual — atualizando a planilha e gravando o log da execução ao final.

## 📂 Estrutura da Pasta

```text
CANHOTOS AUTOMATICOS/
├── onenetwork-bot/
│   ├── .env.example              # Modelo das variáveis de ambiente do robô
│   └── onenetwork-bot.js         # Robô Playwright (login, pesquisa de DT e download de anexos)
├── CANHOTOS AUTOMATICOS.json     # Workflow n8n orquestrador (Webhook, bot, Gemini AI e Google Sheets)
└── README.md                     # Documentação deste módulo
```

## ⚙️ Fluxo Passo a Passo

```text
[ Manual Trigger / Webhook POST ]
              │
              ▼
    [ Ler Controle Lupeon (ARQUIVO) ]
              │
              ▼
    [ Filtrar Fretes Pendentes ]  (ignora UPLOAD preenchido, não-FRETE e REMESSA DUPLA)
              │
              ▼
    [ Listar JPGs e PDFs na Pasta de Rede ]
              │
              ▼
    [ Separar Já Existentes / DTs Duplicadas / DTs a Buscar ]
              │
       ┌──────┴──────────────────────────────────────┐
       │ (tem DTs para buscar)                       │ (sem DTs novas)
       ▼                                             │
    [ Dividir Base64 em blocos (4000 chars) ]        │
       │                                             │
       ▼                                             │
    [ Gravar payload.b64 em disco ]                  │
       │                                             │
       ▼                                             │
    [ Executar onenetwork-bot.js --b64file ]         │
       │                                             │
       ▼                                             │
    [ Desdobrar Anexos para IA ]                     │
       │                                             │
    ┌──┴───────────────────────────┐                 │
    │ (tem fotos)                  │ (sem fotos)     │
    ▼                              │                 │
    [ Loop Fotos (1 por vez) ]     │                 │
       ├─► Aguardar 4s (cota)      │                 │
       ├─► Ler Foto em Base64      │                 │
       ├─► Gemini AI Studio        │                 │
       │    └─(erro)─► Gemini Fallback               │
       └─► Interpretar Resposta IA │                 │
    │                              │                 │
    └──────────────┬───────────────┴─────────────────┘
                   ▼
    [ Consolidar Decisão IA e Arquivos ]
                   │
                   ▼
    [ Mover Arquivos: Pasta Final (<NF>.jpg) ou REVISAR_CANHOTOS ]
                   │
                   ▼
    [ Atualizar STATUS e OBSERVAÇÃO na Planilha ]
                   │
                   ▼
    [ Resumo Final JSON ] ──► [ Gravar Log em LOGS_N8N ]
```

## 📋 Regras de Negócio (Status & Observações)

### Linhas ignoradas antes da consulta
* Linhas cujo campo `EVENTO` não seja `FRETE`.
* Linhas que já possuem valor na coluna `UPLOAD`.
* Linhas cuja `OBSERVAÇÃO` contenha `REMESSA DUPLA`.
* Linhas cujo `STATUS` não esteja entre os filtros selecionados (padrão: `JA TEM CSV E NF`, `FALTA ARQUIVO`, `NAO LIBERADO`).

### Decisão por cenário

| Cenário | Ação em Arquivos | `STATUS` | `OBSERVAÇÃO` |
| --- | --- | --- | --- |
| `.jpg`/`.jpeg` já existe na pasta (com PDF/DACTe ou `JÁ TEM CSV E NF`) | Nenhuma | `PRONTO PARA SUBIR` | `CANHOTO COLETADO` |
| `.jpg`/`.jpeg` já existe na pasta (sem PDF/DACTe ainda) | Nenhuma | Mantém o original | `CANHOTO COLETADO` |
| DT aparece em 2+ fretes na planilha ou abre em árvore no portal | Não pesquisa/ignora | `VERIFICAR NO ONE` | `REMESSA DUPLA` |
| Sem anexo de imagem no portal (`sem_anexo`) | Nenhuma | `FALTA ARQUIVO` | `SEM CANHOTO ONE` |
| PDF de retorno detectado no portal (`pdf_no_portal`) | Ignora download automático | `VERIFICAR NO ONE` | `PDF NO PORTAL` |
| Erro na consulta da DT (`erro_dt`) | Nenhuma | Mantém o original | `REVISAR ANEXO` |
| IA aprova **exatamente 1** imagem (`eh_canhoto: true` e `possui_assinatura_ou_carimbo: true`) | Salva `<NF>.jpg` na pasta final e apaga os demais temporários da NF | `PRONTO PARA SUBIR` (se houver PDF/DACTe) ou mantém | `CANHOTO COLETADO` |
| IA aprova **0** ou **2+** imagens (ou falha na API) | Move todas para `REVISAR_CANHOTOS\<DT>_<NF>_<n>.jpg` | Mantém o original | `REVISAR ANEXO` |

> **Observação sobre PDFs no portal:** o robô nunca clica em anexos `.pdf` (como `POD*.pdf`) para evitar abrir/baixar arquivos fora do padrão de imagem. Quando o nome contém `RETORNO`, ele sinaliza `pdf_no_portal` para verificação manual.

## 🔌 Contrato do Webhook

* **Método:** `POST`
* **Path:** `buscar-canhotos-onenetwork`
* **Body JSON (opcional):** aceita `filtrosStatus`, `filtros` ou `statusFiltro` (array de códigos):

```json
{
  "statusFiltro": ["JA_TEM_CSV_E_NF", "FALTA_ARQUIVO", "NAO_LIBERADO", "EM_BRANCO"]
}
```

Se nenhum filtro for enviado, o workflow assume o padrão `['JA TEM CSV E NF', 'FALTA ARQUIVO', 'NAO LIBERADO']`.

> O nó de log (`Append row in sheet`) lê `body.statusFiltro` para registrar o campo `FILTROS` na aba `LOGS_N8N`.

## 🤖 Configuração do Robô (`onenetwork-bot`)

### Pré-requisitos

* **Node.js** instalado (v18+ recomendado).
* **Google Chrome** instalado na máquina (o robô usa `channel: 'chrome'`).
* Pacote `playwright-core` instalado na pasta do robô:

```bash
cd "CANHOTOS AUTOMATICOS/onenetwork-bot"
npm init -y
npm install playwright-core
```

### Variáveis de Ambiente (`.env`)

O script `onenetwork-bot.js` carrega automaticamente o arquivo `.env` da própria pasta (sem dependências extras como `dotenv`).

1. Copie `.env.example` para `.env`.
2. Preencha os valores reais:

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `ONENETWORK_URL` | Sim | URL inicial do portal One Network da sua operação |
| `ONENETWORK_USER` | Sim | Usuário de acesso ao portal |
| `ONENETWORK_PASS` | Sim | Senha de acesso ao portal |
| `ONENETWORK_SUBREDE` | Não | Nome exato da sub-rede, caso apareça a tela *"Selecione sua sub-rede"* |
| `PASTA_TEMP` | Não | Pasta temporária para salvar as fotos antes da IA (padrão: `./temp_canhotos`) |
| `HEADLESS` | Não | `true` para rodar invisível em segundo plano (recomendado em produção) ou `false` para ver o navegador |

> O arquivo `.env` está protegido pelo `.gitignore` na raiz do repositório e nunca deve ser versionado.

### Teste Isolado pela Linha de Comando

Você pode testar o login e a busca de uma DT específica sem acionar o n8n:

```bash
node onenetwork-bot.js --teste <NUMERO_DA_DT>
```

Os passos de execução são gravados em `stderr` (`[BOT] ...`) para manter o `stdout` exclusivamente em JSON (formato consumido pelo n8n).

## 🔧 Configuração do Workflow no n8n

Após importar `CANHOTOS AUTOMATICOS.json`:

1. **Credencial Google Sheets:** selecione sua **Google Service Account** nos nós `Ler Controle Lupeon`, `Atualizar Coluna STATUS e OBSERVACAO` e `Append row in sheet`.
2. **Placeholders para substituir:**
   * `SEU_ID_PLANILHA` → ID da sua planilha de controle.
   * `SEU_GID_LOGS_N8N` → `gid` da aba de logs (`LOGS_N8N`).
   * `SUA_GEMINI_API_KEY` → sua chave do Google AI Studio nos nós `Validar Canhoto (Gemini AI Studio)` e `Validar Canhoto (Gemini AI Studio)1`.
     * **Dica de segurança:** em produção, prefira criar uma credencial **Query Auth** (`name: key`) no n8n em vez de deixar a chave escrita na query string do nó HTTP.
   * `\\SERVIDOR_REDE\pasta\LUPEON` → caminho de rede/local real onde ficam os `.jpg`/`.pdf` (nos nós `Listar JPGs e PDFs Existentes no L`, `Consolidar Decisao IA e Arquivos` e `Mover Arquivos para L ou Revisao`).
3. **Caminho do robô:** confirme se os nós `Gravar Payload em Disco` e `Executar Robo One Network` apontam para a pasta correta onde `onenetwork-bot.js` está instalado (ex.: `C:\automacoes\ONENETWORK-BOT\`).
4. **Cadência e Fallback da IA:**
   * O nó `Aguardar 4s (Cota Gratuita)` evita estourar limites de requisição por minuto.
   * Caso o nó principal do Gemini retorne erro, o fluxo aciona `Validar Canhoto (Gemini AI Studio)1` lendo a imagem diretamente de `$('Ler Foto em Base64').item.json.stdout`.

## 🩺 Diagnóstico & Logs

* **Erros no portal One Network:** o robô salva automaticamente capturas de tela em `temp_canhotos/`:
  * `debug_login_ou_geral.png` → falha no login ou carregamento inicial.
  * `debug_dt_<DT>.png` → falha ao pesquisar ou abrir anexos de uma DT específica.
* **Logs no Google Sheets:** toda execução grava em `LOGS_N8N` a data/hora, fluxo (`ONE NETWORK`), status (`CONCLUÍDO`, `COM ALERTAS` ou `SEM PENDÊNCIAS`), filtros usados, resumo curto e o relatório completo com as NFs por categoria.
* **Saída limpa do script:** para não quebrar o `JSON.parse` no n8n, nunca adicione `console.log()` de debug em `onenetwork-bot.js` (use sempre `logPasso()`, que escreve em `stderr`).

## 🔐 Segurança & `.gitignore`

* Os arquivos `.env`, `payload.b64`, `temp_canhotos/` e `debug_*.png` são ignorados automaticamente pelo `.gitignore` na raiz.
* Mantenha eventual cópia local não-sanitizada do JSON do workflow fora do Git (ex.: pasta `backups/` ou sufixo `-privado.json`).
