# 🚚 Logistics & Freight Automation Workflows (n8n)

Sistema integrado de automação e auditoria logística desenvolvido em **n8n** e **Node.js (Playwright)**. O projeto automatiza a geração de arquivos de importação TMS, extração de dados fiscais via XML/IMAP e SOAP, conciliação de ocorrências, auditoria de pagamentos e coleta automatizada de comprovantes em portal web B2C.

## 📌 Sumário

* [Estrutura do Repositório](#-estrutura-do-reposit%C3%B3rio)
* [Módulos & Workflows](#-m%C3%B3dulos--workflows)
  * [1. AUTO CSV](#1-auto-csv-gera%C3%A7%C3%A3o-de-csv-para-lupeon)
  * [2. ANÁLISE LUPEON](#2-an%C3%A1lise-lupeon-concilia%C3%A7%C3%A3o-b2c-x-lupeon)
  * [3. PAGOS](#3-pagos-auditoria-de-pagamentos-ma2-x-pepsico)
  * [4. LUPEON CSV](#4-lupeon-csv-exporta%C3%A7%C3%A3o-de-lotes-via-google-sheets)
  * [5. DADOS CIOT](#5-dados-ciot-extra%C3%A7%C3%A3o-de-xml-via-imap)
  * [6. OCORRÊNCIAS AUTOMÁTICAS + Bot B2C](#6-ocorr%C3%AAncias-autom%C3%A1ticas--bot-b2c)
* [🛠️ Tecnologias Utilizadas](#%EF%B8%8F-tecnologias-utilizadas)
* [⚙️ Arquitetura do Processo](#%EF%B8%8F-arquitetura-do-processo)
* [🚀 Como Importar e Usar](#-como-importar-e-usar)
* [📄 Licença](#-licen%C3%A7a)

## 📂 Estrutura do Repositório

```text
├── OCORRENCIAS AUTOMATICAS/
│   ├── b2c-bot/
│   │   └── b2c_comprovantes.js       # Robô Playwright para consulta e impressão de PDFs no portal B2C
│   ├── OCORRENCIAS AUTOMATICAS.json  # Workflow n8n orquestrador (Webhook + leitura de PDF + chamada do bot)
│   └── README.md                     # Documentação detalhada do módulo de Ocorrências e do robô
├── ANALISE LUPEON.json               # Conciliação cruzada entre B2C, Coletas e Lupeon
├── AUTO CSV.json                     # Geração de CSV para importação via PDF + Zimbra SOAP
├── DADOS CIOT.json                   # Monitoramento IMAP e extração de dados de NF-e para emissão de CIOT
├── LUPEON CSV.json                   # Geração de lotes CSV a partir de planilha de controle no Google Sheets
├── PAGOS.json                        # Auditoria de pagamentos e marcação visual via Google Sheets API
└── README.md                         # Documentação geral do repositório
```

## 📦 Módulos & Workflows

### 1. AUTO CSV (Geração de CSV para Lupeon)

* **Arquivo:** `AUTO CSV.json`
* **Função:** Monitora pasta local (`Z:\`), extrai dados de PDFs de NFS-e via Regex, consulta o Webmail Zimbra via API SOAP para baixar o XML da NF-e de origem e monta o `.csv` no layout exigido pelo TMS Lupeon.
* **Destaques Técnicos:**
  * Tratamento específico para layouts de NFS-e e eventos de **Deslocamento Vazio**.
  * Autenticação e busca de anexos MIME via protocolo **SOAP/XML**.
  * Movimentação automática dos PDFs processados via **PowerShell**.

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
* **Função:** Recebe requisição via Webhook, identifica notas fiscais sem comprovante de ocorrência, extrai o número da OC e o tipo de evento no PDF e aciona um robô **Playwright** em segundo plano para consultar o portal B2C, validar autorização de pagamento e salvar o comprovante em PDF.
* 👉 **[Acesse a documentação completa do módulo e do robô aqui](./OCORRENCIAS%20AUTOMATICAS/README.md)**.

## 🛠️ Tecnologias Utilizadas

* **Orquestração de Processos:** [n8n](https://n8n.io/)
* **Automação Web (RPA):** [Playwright](https://playwright.dev/) (Node.js + Google Chrome Headless)
* **Linguagem Principal:** JavaScript (Node.js ES6+)
* **Automação de SO / Arquivos:** PowerShell (Windows Management & Excel COM Objects)
* **APIs e Protocolos:**
  * Google Sheets API v4 (REST & Service Accounts)
  * Zimbra Webmail API (SOAP / XML over HTTPS)
  * IMAP (Leitura de e-mails e anexos XML)

## ⚙️ Arquitetura do Processo

```text
[ NFS-e PDFs (Z:) ] ────────► [ AUTO CSV ] ──────► [ Zimbra SOAP ] ───────► [ CSV Lupeon ]
[ Google Sheets ] ──────────► [ LUPEON CSV ] ────────────────────────────► [ Lotes CSV ]
[ E-mail IMAP (XML) ] ──────► [ DADOS CIOT ] ────────────────────────────► [ Arquivos .txt CIOT ]

[ B2C + Coletas + Lupeon ] ─► [ ANÁLISE LUPEON ] ────────────────────────► [ Pendências .xlsx ]
[ Relatório Pagos .xls ] ───► [ PAGOS ] ─────────► [ Google Sheets API ] ► [ Destaque + Faltantes ]

[ Webhook ] ────────────────► [ OCORRÊNCIAS ] ───► [ Playwright B2C Bot ] ► [ Comprovantes .pdf ]
```

## 🚀 Como Importar e Usar

### Pré-requisitos

* Instância do **n8n** rodando em ambiente Windows (necessário para os nós que executam comandos PowerShell e caminhos locais).
* **Node.js** instalado (com `playwright-core` para o módulo de ocorrências).
* Credencial de **Google Service Account** com acesso às planilhas utilizadas nos fluxos `PAGOS` e `LUPEON CSV`.
* Credenciais de acesso ao Webmail Zimbra (SOAP) e servidor IMAP.

### Passos para Importação

1. **Clone o repositório:**

   ```bash
   git clone https://github.com/sousa2008/n8n-logistics-automation
   ```
2. **Importe os Workflows no n8n:**
   * Acesse **Workflows** → **Import from File** e selecione os arquivos `.json` desejados.
3. **Configure Credenciais e Caminhos:**
   * Substitua os placeholders (`SEU_EMAIL_AQUI`, `SUA_SENHA_AQUI`, `SEU_ID_PLANILHA`, `CREDENTIAL_ID` e caminhos de diretórios) pelos dados do seu ambiente.
   * Para configurar o robô de comprovantes, siga as instruções em [`OCORRENCIAS AUTOMATICAS/README.md`](./OCORRENCIAS%20AUTOMATICAS/README.md).

## 📄 Licença

Este projeto está sob a licença [MIT](LICENSE).