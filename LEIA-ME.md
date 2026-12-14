# Pedidos · Temperos da Nona

App de comandas do restaurante: catálogo de produtos (Buffet, À la minuta, Porções avulsas, Bebidas), comanda impressa na impressora térmica e relatório de vendas (total, ticket médio e vendas por categoria).

Usa o **mesmo projeto Firebase do app Caixa** (`caixa-restaurante-d257e`): o mesmo login (Google ou e-mail e senha) e o mesmo banco de dados, em coleções separadas (`pedidos_produtos` e `pedidos_vendas`).

## Quem pode usar

Só os e-mails da lista `emailsDonos` em `firebase-config.js` **e** em `emailsDonos()` no `firestore.rules`. As duas listas têm que ser iguais.

## Regras do Firestore

O arquivo `firestore.rules` deste repositório é o arquivo **completo** que está publicado no Firebase (regras do Caixa + bloco "App de Pedidos"). Se um dia colar as regras do repositório `caixa-restaurante` no Firebase, cole este arquivo, senão o app de pedidos para de funcionar.

## Para nunca perder dados

- As vendas **não podem ser alteradas nem apagadas** pelo app: as regras do Firestore bloqueiam.
- Sem internet, a comanda é guardada no aparelho e sobe sozinha quando a conexão volta.
- Na aba **Vendas** há **Baixar planilha (Excel)** e **Baixar backup (.json)**. Baixe uma vez por semana e guarde no Google Drive.

## Impressão

O botão **Imprimir comanda** abre a impressão do navegador num cupom de 80 mm. No computador do caixa, deixe a Gertec G250 como impressora padrão do Windows (driver da Gertec, papel 80 mm, sem margens).

## Atualizar o app

1. Suba os arquivos alterados aqui no GitHub.
2. No `sw.js`, aumente o número em `pedidos-v1` (v2, v3…), para os aparelhos pegarem a versão nova.

## Instalar no celular

- **Android (Chrome):** menu ⋮ > Instalar app.
- **iPhone (Safari):** Compartilhar > Adicionar à Tela de Início.
