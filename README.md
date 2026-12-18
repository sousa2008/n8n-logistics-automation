# 🚚 Logistics & Freight Automation Workflows (n8n)

Sistema integrado de automação e auditoria logística desenvolvido em **n8n**, **Node.js (Playwright)** e **Google Gemini API**. O projeto automatiza a geração de arquivos de importação TMS, extração de dados fiscais via XML/IMAP e SOAP, conciliação de ocorrências, auditoria de pagamentos, coleta de comprovantes em portal web B2C e download + validação visual de canhotos no One Network.

## 📌 Sumário

* [Estrutura do Repositório](#-estrutura-do-reposit%C3%B3rio)
* [Módulos & Workflows](#-m%C3%B3dulos--workflows)
  * [1. AUTO CSV](#1-auto-csv-gera%C3%A7%C3%A3o-de-csv-para-lupeon)
  * [2. ANÁLISE LUPEON](#2-an%C3%A1lise-lupeon-concilia%C3%A7%C3%A3o-b2c-x-lupeon)
  * [3. PAGOS](#3-pagos-auditoria-de-pagamentos-ma2-x-pepsico)
  * [4. LUPEON CSV](#4-lupeon-csv-exporta%C3%A7%C3%A3o-de-lotes-via-google-sheets)
  * [5. DADOS CIOT](#5-dados-ciot-extra%C3%A7%C3%A3o-de-xml-via-imap)
  * [6. OCORRÊNCIAS AUTOMÁTICAS + Bot B2C](#6-ocorr%C3%AAncias-autom%C3%A1ticas--bot-b2c)
  * [7. CANHOTOS AUTOMÁTICOS (One Network + IA)](#7-canhotos-autom%C3%A1ticos-one-network--ia)
* [🛠️ Tecnologias Utilizadas](#%EF%B8%8F-tecnologias-utilizadas)
* [⚙️ Arquitetura do Processo](#%EF%B8%8F-arquitetura-do-processo)
* [🔐 Segurança, `.env` e `.gitignore`](#-seguran%C3%A7a-env-e-gitignore)
* [🚀 Como Importar e Usar](#-como-importar-e-usar)
* [📄 Licença](#-licen%C3%A7a)

## 📂 Estrutura do Repositório

```text
├── CANHOTOS AUTOMATICOS/
│   ├── onenetwork-bot/
│   │   ├── .env.example              # Modelo das variáveis de ambiente do bot One Network
│   │   └── onenetwork-bot.js         # Robô Playwright para busca e download de anexos no One Network
│   ├── CANHOTOS AUTOMATICOS.json     # Workflow n8n orquestrador (One Network + Gemini AI + Sheets)
│   └── README.md                     # Documentação detalhada do fluxo de canhotos e do bot
├── OCORRENCIAS AUTOMATICAS/
│   ├── b2c-bot/
│   │   ├── .env.example              # Modelo das variáveis de ambiente do bot B2C
│   │   └── b2c_comprovantes.js       # Robô Playwright para consulta e impressão de PDFs no portal B2C
│   ├── OCORRENCIAS AUTOMATICAS.json  # Workflow n8n orquestrador (Webhook + leitura de PDF + bot + logs)
│   └── README.md                     # Documentação detalhada do módulo de Ocorrências e do robô
├── ANALISE LUPEON.json               # Conciliação cruzada entre B2C, Coletas e Lupeon
├── AUTO CSV.json                     # Geração de CSV para importação via PDF + Zimbra SOAP (com cache de token)
├── DADOS CIOT.json                   # Monitoramento IMAP e extração de dados de NF-e para emissão de CIOT
├── LUPEON CSV.json                   # Geração de lotes CSV a partir de planilha de controle no Google Sheets
├── PAGOS.json                        # Auditoria de pagamentos e marcação visual via Google Sheets API
├── .gitignore                        # Regras para ignorar .env, backups privados e arquivos temporários
└── README.md                         # Documentação geral do repositório
```

## 📦 Módulos & Workflows

### 1. AUTO CSV (Geração de CSV para Lupeon)

* **Arquivo:** `AUTO CSV.json`
* **Função:** Monitora pasta local (`Z:\`) a cada 3 minutos, extrai dados de PDFs de NFS-e via Regex, consulta o Webmail Zimbra via API SOAP para baixar o XML da NF-e de origem e monta o `.csv` no layout exigido pelo TMS Lupeon.
* **Destaques Técnicos:**
  * Tratamento específico para múltiplos layouts de NFS-e e eventos de **Deslocamento Vazio**.
  * **Cache de token de autenticação Zimbra (30 minutos)** via `staticData` (`VERIFICAR TOKEN` / `SALVAR TOKEN` / `TOKEN PRONTO`), evitando logins desnecessários a cada execução.
  * **Cooldown de 15 minutos** (`FILTRAR COOLDOWN`) para PDFs cujo e-mail correspondente ainda não chegou à caixa de entrada.
  * Autenticação e busca de anexos MIME via protocolo **SOAP/XML** com `batchSize: 1` e intervalo controlado.
  * Movimentação automática dos PDFs processados e gravação dos CSVs via **PowerShell**.

### 2. ANÁLISE LUPEON (Conciliação B2C x Lupeon)

* **Arquivo:** `ANALISE LUPEON.json`
* **Função:** Cruza relatórios do Monitoramento B2C, planilha de Coletas e cadastro do Lupeon para identificar Ocorrências (OCs) elegíveis que ainda não foram lançadas ou apresentam divergência de status.
* **Destaques Técnicos:**
  * Regras de negócio para filtrar soluções cobráveis (reentrega, retorno parcial, pagamento autorizado) versus ocorrências sem custo.
  * Leitura de planilhas Excel complexas via PowerShell COM Objects e geração de relatório consolidado (`Relatorio_Pendencias_DT.xlsx`).

### 3. PAGOS (Auditoria de Pagamentos MA2 x PepsiCo)

* **Arquivo:** `PAGOS.json`
* **Função:** Compara o relatório de fretes pagos pela PepsiCo (`.xls`) com a planilha de controle no Google Sheets.
* **Destaques Técnicos:**
  * Consulta em lote multi-abas (`batchGetByDataFilter`) via **Google Sheets API v4**.
  * Destaque visual automático (pinta as células localizadas em **Ciano** via `batchUpdate`).
  * Exportação de relatório `.csv` contendo apenas as notas não localizadas (`Notas_Faltantes_MA2.csv`).

### 4. LUPEON CSV (Exportação de Lotes via Google Sheets)

* **Arquivo:** `LUPEON CSV.json`
* **Função:** Acionado via Webhook, lê a planilha de controle no Google Sheets e gera três arquivos `.csv` distintos conforme o status operacional (`subir-oc.csv`, `subir.csv` e `pendentes.csv`), retornando o resumo da execução na resposta HTTP.

### 5. DADOS CIOT (Extração de XML via IMAP)

* **Arquivo:** `DADOS CIOT.json`
* **Função:** Monitora caixa de entrada via **IMAP**, captura anexos `.xml` de NF-e, extrai dados fiscais e de transporte (CEPs, CNPJ, destinatário, placa, peso bruto e número da DT) e grava arquivos `.txt` individuais por DT para emissão de CIOT.

### 6. OCORRÊNCIAS AUTOMÁTICAS + Bot B2C

* **Pasta:** [`OCORRENCIAS AUTOMATICAS/`](./OCORRENCIAS%20AUTOMATICAS/)
* **Função:** Acionado via Webhook (`POST /webhook/baixar-comprovantes-b2c`) com filtros de status enviados pela planilha (`EM_BRANCO`, `NAO_LIBERADO`), identifica notas fiscais sem comprovante de ocorrência na pasta `L:\`, extrai OC, DT e evento do PDF e aciona o robô **Playwright** (`b2c_comprovantes.js`) para consultar o portal B2C, validar autorização de pagamento (incluindo regras para **DESCARGA**, **ESTADIA** e **DESLOCAMENTO**) e salvar o comprovante em PDF.
* **Destaques Recentes:**
  * Credenciais do robô B2C agora carregadas via arquivo `.env` local (sem senha fixa no código).
  * Registro automático de resumo e alertas na aba `LOGS_N8N` da planilha de controle.
  * Marcação automática de PDFs sem OC encontrada (`FALTA ARQUIVO` / `Verificar manual (sem OC no PDF)`).
* 👉 **[Acesse a documentação completa do módulo e do robô aqui](./OCORRENCIAS%20AUTOMATICAS/README.md)**.

### 7. CANHOTOS AUTOMÁTICOS (One Network + IA)

* **Pasta:** [`CANHOTOS AUTOMATICOS/`](./CANHOTOS%20AUTOMATICOS/)
* **Função:** Acionado manualmente ou via Webhook (`POST /webhook/buscar-canhotos-onenetwork`), lê os fretes pendentes na planilha de controle, ignora notas cujo `.jpg` já exista ou com DT duplicada/remessa dupla, aciona o robô **Playwright** (`onenetwork-bot.js`) para baixar os anexos de evento no portal **One Network (Blue Yonder)** e utiliza **Google Gemini API** (com fallback automático) para validar se a imagem é realmente um canhoto de DANFE assinado ou carimbado antes de salvar na pasta operacional ou enviar para `REVISAR_CANHOTOS`.
* **Destaques Técnicos:**
  * Credenciais do portal One Network isoladas via `.env` local.
  * Transferência segura de payload grande em Base64 por arquivo (`--b64file payload.b64`), evitando limite de linha de comando do Windows.
  * Validação visual por IA com controle de cadência (`Wait 4s`), fallback de modelo e log automático na aba `LOGS_N8N`.
* 👉 **[Acesse a documentação completa do fluxo de canhotos e do robô aqui](./CANHOTOS%20AUTOMATICOS/README.md)**.

## 🛠️ Tecnologias Utilizadas

* **Orquestração de Processos:** [n8n](https://n8n.io/)
* **Automação Web (RPA):** [Playwright](https://playwright.dev/) (`playwright-core` + Google Chrome)
* **Validação Visual com IA:** Google Gemini API (AI Studio)
* **Linguagem Principal:** JavaScript (Node.js ES6+)
* **Automação de SO / Arquivos:** PowerShell (Windows Management & Excel COM Objects)
* **APIs e Protocolos:**
  * Google Sheets API v4 (REST & Service Accounts)
  * Zimbra Webmail API (SOAP / XML over HTTPS)
  * IMAP (Leitura de e-mails e anexos XML)

## ⚙️ Arquitetura do Processo

```text
[ NFS-e PDFs (Z:) ] ────────► [ AUTO CSV (Token Cache) ] ─► [ Zimbra SOAP ] ─────────► [ CSV Lupeon ]
[ Google Sheets ] ──────────► [ LUPEON CSV ] ────────────────────────────────────────► [ Lotes CSV ]
[ E-mail IMAP (XML) ] ──────► [ DADOS CIOT ] ────────────────────────────────────────► [ Arquivos .txt CIOT ]

[ B2C + Coletas + Lupeon ] ─► [ ANÁLISE LUPEON ] ────────────────────────────────────► [ Pendências .xlsx ]
[ Relatório Pagos .xls ] ───► [ PAGOS ] ──────────────────► [ Google Sheets API ] ───► [ Destaque + Faltantes ]

[ Webhook + Sheets ] ───────► [ OCORRÊNCIAS ] ────────────► [ Playwright B2C Bot ] ──► [ Comprovantes .pdf + LOGS_N8N ]
[ Webhook + Sheets ] ───────► [ CANHOTOS AUTOMÁTICOS ] ───► [ One Network Bot ] ─────► [ Gemini AI ] ─► [ .jpg / REVISAR + LOGS_N8N ]
```

## 🔐 Segurança, `.env` e `.gitignore`

Os arquivos deste repositório são **sanitizados** (sem senhas, chaves de API, e-mails reais, CNPJs, CEPs, IDs de planilha ou nomes de servidor de rede).

* **`.gitignore` não guarda senhas** — ele apenas diz ao Git quais arquivos **não** devem ser enviados para o GitHub.
* **Para os robôs `.js`:** copie `.env.example` para `.env` na mesma pasta de cada bot e preencha seus dados reais localmente. O `.gitignore` bloqueia automaticamente qualquer `.env`.
* **Para os workflows `.json` do n8n:** se quiser manter um backup rápido pronto para restaurar sem precisar redigitar credenciais e caminhos, salve as versões com dados reais dentro de uma pasta `backups/` ou com o sufixo `-privado.json` (ambos já ignorados pelo `.gitignore`). No dia a dia, prefira configurar chaves e logins em **Credenciais nativas do n8n** (por exemplo *Query Auth* para a API do Gemini) ou variáveis de ambiente.

## 🚀 Como Importar e Usar

### Pré-requisitos

* Instância do **n8n** rodando em ambiente Windows (necessário para os nós que executam comandos PowerShell e caminhos de rede).
* **Node.js** instalado (com `playwright-core` instalado para os módulos `b2c-bot` e `onenetwork-bot`).
* Credencial de **Google Service Account** com acesso às planilhas utilizadas nos fluxos.
* Credenciais de acesso ao Webmail Zimbra (SOAP), servidor IMAP, portal B2C, One Network e chave da **Google Gemini API**.

### Passos para Importação

1. **Clone o repositório:**

   ```bash
   git clone https://github.com/sousa2008/n8n-logistics-automation
   ```
2. **Importe os Workflows no n8n:**
   * Acesse **Workflows** → **Import from File** e selecione os arquivos `.json` desejados.
3. **Configure Credenciais, Variáveis e Caminhos:**
   * Substitua os placeholders nos workflows (`SEU_EMAIL_ZIMBRA`, `SUA_SENHA_ZIMBRA`, `SEU_WEBMAIL_ZIMBRA`, `SUA_GEMINI_API_KEY`, `SEU_ID_PLANILHA`, `SEU_GID_ARQUIVO`, `SEU_GID_LOGS_N8N`, `CREDENTIAL_ID`, `CNPJ_EMBARCADOR`, `CNPJ_TRANSPORTADORA`, `CEP_ORIGEM`, `CEP_DESTINO`, `RAZAO_DESTINATARIO` e `\\SERVIDOR_REDE\pasta\LUPEON`) pelos dados do seu ambiente.
   * Nos robôs Node.js, copie `.env.example` para `.env` e preencha as credenciais.
   * Siga as instruções específicas em:
     * [`OCORRENCIAS AUTOMATICAS/README.md`](./OCORRENCIAS%20AUTOMATICAS/README.md)
     * [`CANHOTOS AUTOMATICOS/README.md`](./CANHOTOS%20AUTOMATICOS/README.md)

## 📄 Licença

Este projeto está sob a licença [MIT](LICENSE).
