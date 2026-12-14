# 🤖 Ocorrências Automáticas & Bot B2C (n8n + Playwright)

Módulo responsável por automatizar a busca, validação e emissão de comprovantes de ocorrências (extra-frete) no portal web B2C a partir de notas fiscais (NFS-e e DACTE) armazenadas em rede.

## 📋 Como Funciona

O fluxo combina um **workflow n8n** (orquestração, leitura de arquivos e regras de negócio) com um **script Node.js/Playwright** (automação de navegador):

1. **Acionamento via Webhook:** O n8n recebe uma requisição `POST` no endpoint `/baixar-comprovantes-b2c`.
2. **Varredura de Diretório:** Lista os arquivos `.pdf` modificados nos últimos 30 dias na unidade mapeada (`L:\`) e descarta imediatamente as notas que já possuem comprovante salvo (`<OC> <NF>.pdf` ou `<NF> - oc.pdf`).
3. **Extração e Regra de Negócio:**
   * Lê o texto de cada PDF pendente e extrai o **Tipo de Evento**, **Número da OC** e **DT**.
   * Descarta documentos referentes apenas a frete comum (`EVENTO FRETE`).
   * Para eventos de **`DESCARGA`**, ativa a flag `validarAutorizacao: true` (exige aprovação financeira no portal antes de salvar). Para outros eventos (`REENTREGA`, `DEVOLUÇÃO`, `RETORNO`), permite o download direto.
4. **Automação Web com Playwright (`b2c_comprovantes.js`):**
   * Envia a fila de pendências codificada em Base64 para o script Node.js.
   * O robô abre o Google Chrome em modo *headless*, realiza login no portal B2C, navega até *Dificuldade Entrega → Consulta* e pesquisa cada OC.
   * Verifica se a solução consta exatamente como **`PAGAMENTO AUTORIZADO`** (quando aplicável, evitando baixar comprovantes com status `AGUARD. RECIBO`).
   * Imprime a tela de detalhes em formato PDF A4 diretamente na pasta de destino (`<OC> <NF>.pdf`).
5. **Retorno Estruturado:** O n8n consolida os resultados e devolve via Webhook a lista de notas liberadas e o resumo de arquivos salvos, pendentes ou com erro.

## 📂 Arquivos do Módulo

```text
OCORRENCIAS AUTOMATICAS/
├── b2c-bot/
│   └── b2c_comprovantes.js       # Script Playwright de automação no portal B2C
├── OCORRENCIAS AUTOMATICAS.json  # Workflow exportado do n8n
└── README.md                     # Esta documentação
```

## ⚙️ Configuração e Instalação

### 1. Dependências do Robô (`b2c-bot`)

Certifique-se de ter o **Node.js** e o **Google Chrome** instalados na máquina onde o n8n executa:

```bash
cd b2c-bot
npm init -y
npm install playwright-core
```

### 2. Credenciais e Caminhos no Script

Edite o bloco de configuração no topo do arquivo `b2c-bot/b2c_comprovantes.js`:

```javascript
const B2C_LOGIN_URL = 'https://portal-b2c.exemplo.com.br/Login.aspx';
const B2C_USER = 'USUARIO AQUI';
const B2C_PASS = 'SENHA AQUI';
const PASTA_SAIDA = 'L:\\';
const HEADLESS = true; // Altere para false caso precise acompanhar a execução visualmente
```

### 3. Ajuste no Workflow n8n

1. Importe o arquivo `OCORRENCIAS AUTOMATICAS.json` no seu n8n.
2. Abra o nó **Consultar B2C e Salvar PDFs** (`Execute Command`) e aponte o caminho absoluto onde você salvou o script:

   ```bash
   node C:\caminho\para\b2c-bot\b2c_comprovantes.js {{ JSON.stringify($input.all().map(i => i.json)).base64Encode() }}
   ```
3. Ative o workflow para habilitar a URL de produção do Webhook.

## 🔌 Exemplo de Resposta do Webhook

Ao enviar um `POST` para a URL do Webhook, o fluxo retorna um JSON no seguinte formato:

```json
{
  "mensagem": "✅ Salvos agora na L:\\: 2\n⏳ Aguardando recibo no B2C: 1\n📁 Já existiam na L:\\: 0\n\nNovos arquivos:\n- 1604390 26303.pdf\n- 1604412 33095.pdf\n\nPendentes (Aguard. Recibo):\n- NF 26310 (OC 1604500)",
  "notasLiberadas": [
    "26303",
    "33095"
  ]
}
```