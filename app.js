import * as CFG from "./firebase-config.js";
import { criarBackend } from "./dados.js";
import { gerarXlsx } from "./planilha.js";

const DONOS = (CFG.emailsDonos || []).map(e => String(e).trim().toLowerCase());
const CATS = ["Buffet", "À la minuta", "Porções avulsas", "Bebidas"];
const COR = { "Buffet": "#6b4f2a", "À la minuta": "#2f6b3a", "Porções avulsas": "#b5762a", "Bebidas": "#3d6f8e" };
const COL_P = "pedidos_produtos", COL_V = "pedidos_vendas";
// Cardápio de dezembro de 2026 (porções avulsas com preço de exemplo). Usado só no botão "Carregar o cardápio atual".
const CARDAPIO = [
  ["Prato do dia", "Buffet", 2400], ["Buffet livre (1 carne)", "Buffet", 2890], ["Buffet para levar (1 carne)", "Buffet", 2690],
  ["À la minuta de frango", "À la minuta", 2590], ["À la minuta de frango acebolado", "À la minuta", 2690], ["À la minuta de frango à milanesa", "À la minuta", 2790], ["À la minuta de frango à parmegiana", "À la minuta", 2990],
  ["À la minuta de carne", "À la minuta", 2890], ["À la minuta de carne acebolada", "À la minuta", 2990], ["À la minuta de carne à milanesa", "À la minuta", 3090], ["À la minuta de carne à parmegiana", "À la minuta", 3490],
  ["Arroz", "Porções avulsas", 800], ["Feijão", "Porções avulsas", 800], ["Salada", "Porções avulsas", 800], ["Batata frita", "Porções avulsas", 1500], ["Farofa", "Porções avulsas", 600], ["Ovo frito", "Porções avulsas", 300],
  ["Refrigerante 200ml", "Bebidas", 300], ["Refrigerante 220ml", "Bebidas", 400], ["Refrigerante 350ml", "Bebidas", 600], ["Refrigerante 600ml", "Bebidas", 800], ["Lemon Fresh", "Bebidas", 700], ["Água com gás", "Bebidas", 400], ["Água sem gás", "Bebidas", 400], ["Suco lata", "Bebidas", 500],
];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = c => "R$ " + ((+c || 0) / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+,)/g, ".");
const tot = it => (it || []).reduce((a, i) => a + (+i.q || 0) * (+i.v || 0), 0);
const pad2 = n => String(n).padStart(2, "0");
const isoDia = d => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
const quando = v => (v = v.orig || v.criadoEm, v && v.toMillis ? v.toMillis() : (v && v.seconds ? v.seconds * 1000 : Date.now()));
function centavos(s) {
  s = String(s ?? "").trim().replace(/R\$|\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

let toastT;
function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2800); }
function setSync(k, t) { $("#sync").dataset.s = k; $("#syncT").textContent = t; }
const erro = e => (e && e.code === "permission-denied" ? "Sua conta não tem permissão para isso." : "Não foi possível salvar agora. Confira a internet e tente de novo.");
function authError(e) {
  const c = (e && e.code) || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "E-mail ou senha incorretos.";
  if (c.includes("email-already-in-use")) return "Esse e-mail já tem conta. Toque em Entrar.";
  if (c.includes("weak-password")) return "Use uma senha com pelo menos 8 caracteres.";
  if (c.includes("invalid-email")) return "Esse e-mail não parece válido.";
  if (c.includes("too-many-requests")) return "Muitas tentativas. Espere alguns minutos.";
  if (c.includes("network")) return "Sem internet. Confira a conexão.";
  if (c.includes("popup-closed") || c.includes("cancelled-popup")) return "A janela do Google foi fechada antes de terminar.";
  if (c.includes("unauthorized-domain")) return "Este endereço ainda não foi autorizado no Firebase.";
  if (c.includes("operation-not-allowed")) return "Esse tipo de login ainda não foi ativado no Firebase.";
  if (c.includes("account-exists-with-different-credential")) return "Esse e-mail já tem conta com senha. Entre com e-mail e senha.";
  return "Não deu certo. Tente de novo.";
}

/* ================= estado ================= */
let be, user = null, cat = [], vendas = [], cmd = [], aba = "Buffet", per = "hoje", edit = false, edId = null, ready = false, unsubs = [], ultima = null, editando = null;
const TELAS = ["#v-loading", "#v-auth", "#v-verify", "#v-denied", "#home", "#app"];
function show(id) { TELAS.forEach(t => ($(t).hidden = t !== id)); }

/* ================= navegação ================= */
const VIEWS = ["comanda", "vendas", "catalogo"];
function ir() {
  if (!ready) return;
  const h = location.hash.slice(1), v = VIEWS.includes(h) ? h : "";
  show(v ? "#app" : "#home");
  for (const s of VIEWS) $("#" + s).hidden = s !== v;
  document.querySelectorAll("header [data-go]").forEach(b => (b.dataset.go === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  render(); scrollTo(0, 0);
}
function render() { const v = location.hash.slice(1); if (v === "comanda") rCmd(); if (v === "vendas") rVendas(); if (v === "catalogo") rCat(); }
document.addEventListener("click", e => {
  const b = e.target.closest("[data-go]"); if (!b) return;
  const nh = VIEWS.includes(b.dataset.go) ? "#" + b.dataset.go : "";
  if (location.hash === nh) { ir(); return; }
  if (nh) location.hash = nh; else { history.pushState("", document.title, location.pathname + location.search); ir(); }
});
addEventListener("hashchange", ir);

/* ================= comanda ================= */
const prox = () => vendas.reduce((a, v) => Math.max(a, +v.n || 0), 0) + 1;
const ordem = (a, b) => (a.o ?? 999) - (b.o ?? 999) || String(a.n).localeCompare(String(b.n));
function rCmd() {
  $("#ctabs").innerHTML = CATS.map(c => `<button role="tab" aria-selected="${c === aba}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  $("#prods").innerHTML = cat.filter(p => p.c === aba).sort(ordem).map(p => {
    const q = cmd.filter(i => i.id === p.id).reduce((a, i) => a + i.q, 0), pd = String(p.n).toLowerCase() === "prato do dia";
    return `<button class="prod${pd ? " hi" : ""}" data-id="${esc(p.id)}">${pd ? "<em>Destaque</em>" : ""}<b>${esc(p.n)}</b><span>${brl(p.v)}</span>${q && !edit ? `<i>${q}</i>` : ""}${edit ? '<span class="ed"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></span>' : ""}</button>`;
  }).join("") + `<button class="prod plus" id="novo" aria-label="Adicionar produto em ${esc(aba)}">+<small>Adicionar</small></button>`;
  $("#itens").innerHTML = cmd.length ? cmd.map((i, k) => `<div class="item"><div class="row"><span>${esc(i.n)}</span><b>${brl(i.q * i.v)}</b></div>
  <div class="row" style="margin-top:6px"><div class="qty"><button data-m="${k}" aria-label="Menos">−</button><b style="min-width:24px;text-align:center">${i.q}</b><button data-p="${k}" aria-label="Mais">+</button></div></div>
  <input data-o="${k}" value="${esc(i.o)}" maxlength="120" placeholder="Observação (ex: sem cebola)" aria-label="Observação">${i.c === "À la minuta" ? `<button class="pl" data-l="${k}" aria-pressed="${!!i.l}">${i.l ? "✓ PRA LEVAR" : "PRA LEVAR"}</button>` : ""}</div>`).join("") : '<div class="empty">Toque nos produtos para montar a comanda.</div>';
  $("#tot").textContent = brl(tot(cmd)); $("#enviar").disabled = $("#salvar").disabled = !cmd.length;
  $("#titCmd").textContent = editando ? "Editando comanda #" + String(editando.n).padStart(3, "0") : "Comanda #" + String(prox()).padStart(3, "0");
  $("#salvar").textContent = editando ? "Salvar alterações" : "Salvar sem imprimir";
  $("#enviar").textContent = editando ? "Salvar e imprimir" : "Imprimir comanda";
  $("#limpar").textContent = editando ? "Cancelar edição" : "Limpar comanda";
}
$("#ctabs").addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (b) { aba = b.dataset.c; rCmd(); } });
$("#prods").addEventListener("click", e => {
  const b = e.target.closest(".prod"); if (!b) return;
  if (b.id === "novo") { abrirP(null); return; }
  if (edit) { abrirP(b.dataset.id); return; }
  const p = cat.find(x => x.id === b.dataset.id); if (!p) return;
  const ex = cmd.find(i => i.id === p.id && !i.o && !i.l);
  ex ? ex.q++ : cmd.push({ id: p.id, n: p.n, c: p.c, v: +p.v, q: 1, o: "" });
  rCmd();
});
$("#itens").addEventListener("click", e => {
  const m = e.target.dataset.m, p = e.target.dataset.p;
  if (m !== undefined) { cmd[m].q--; if (!cmd[m].q) cmd.splice(m, 1); rCmd(); }
  if (p !== undefined) { cmd[p].q++; rCmd(); }
  const l = e.target.closest("[data-l]")?.dataset.l;
  if (l !== undefined) { cmd[l].l = !cmd[l].l; rCmd(); }
});
$("#itens").addEventListener("input", e => { const o = e.target.dataset.o; if (o !== undefined) cmd[o].o = e.target.value; });
$("#limpar").addEventListener("click", () => { const ed = editando; cmd = []; editando = null; rCmd(); if (ed) location.hash = "#vendas"; });
$("#edMode").addEventListener("click", () => {
  edit = !edit; $("#edMode").setAttribute("aria-pressed", edit);
  $("#edMode").textContent = edit ? "Concluir edição" : "Editar produtos"; $("#edNote").hidden = !edit; rCmd();
});

/* ================= produto ================= */
$("#pC").innerHTML = CATS.map(c => `<option>${esc(c)}</option>`).join("");
function abrirP(id) {
  edId = id; const p = id ? cat.find(x => x.id === id) : { n: "", v: null, c: aba }; if (!p) return;
  $("#pT").firstChild.textContent = id ? "Editar produto" : "Novo produto em " + aba;
  $("#pN").value = p.n; $("#pV").value = p.v == null ? "" : (p.v / 100).toFixed(2).replace(".", ","); $("#pC").value = p.c; $("#pDel").hidden = !id;
  $("#dlgP").classList.add("on"); $("#pN").focus();
}
const fecharP = () => $("#dlgP").classList.remove("on");
$("#pX").addEventListener("click", fecharP);
$("#fmP").addEventListener("submit", async e => {
  e.preventDefault();
  const v = centavos($("#pV").value);
  if (v == null) { toast("Digite o preço, por exemplo 24,00"); return; }
  const d = { n: $("#pN").value.trim().slice(0, 80) || "Produto", v, c: $("#pC").value };
  try {
    if (edId) { const old = cat.find(x => x.id === edId); await be.set(COL_P, edId, { ...d, o: old?.o ?? 999 }); }
    else await be.add(COL_P, { ...d, o: 999 });
    fecharP(); toast("Produto salvo");
  } catch (err) { toast(erro(err)); }
});
$("#pDel").addEventListener("click", async () => { try { await be.del(COL_P, edId); fecharP(); toast("Produto removido"); } catch (err) { toast(erro(err)); } });

/* ================= cupom e impressão ================= */
const pad = (a, b, w = 48) => a + " ".repeat(Math.max(1, w - a.length - b.length)) + b;
function wrap(s, w) { const out = []; let l = ""; for (const p of String(s).split(" ")) { if ((l + " " + p).trim().length > w) { out.push(l); l = p; } else l = (l + " " + p).trim(); } if (l) out.push(l); return out.length ? out : [""]; }
/* ===== Aparência da nota impressa =====
   Para mudar o jeito que a nota sai, mexa só aqui:
   fonte       = tamanho da letra dos itens (em px). 12 = pequena, 15 = média, 18 = grande.
   fonteGrande = tamanho do nome, do número da comanda e do TOTAL.
   negrito     = true deixa tudo em negrito, false deixa normal.
   As colunas se ajustam sozinhas ao tamanho da letra (papel de 80mm). */
const NOTA = { fonte: 18, fonteGrande: 24, negrito: true };
const colunas = px => Math.floor(72 / (0.6 * px * 0.2646)) - 1;
function cupom(v, re) {
  const W = colunas(NOTA.fonte), G = colunas(NOTA.fonteGrande);
  const d = new Date(quando(v)), h = d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const c = (s, w = W) => " ".repeat(Math.max(0, Math.floor((w - s.length) / 2))) + s;
  const L = [], g = s => L.push([s, true]), n = s => L.push([s, false]), inv = (s, big) => L.push([s, big, true]);
  g(c("TEMPEROS DA NONA", G)); g(c("COMANDA #" + String(v.n).padStart(3, "0"), G)); n(c(h));
  if (v.it.some(i => i.l)) { n(" "); inv(c("PRA LEVAR", G), true); }
  if (re) n(c("*** REIMPRESSAO ***"));
  if (v.editadoDe) n(c("*** COMANDA ALTERADA ***"));
  n("-".repeat(W));
  for (const i of v.it) {
    const val = brl(i.q * i.v), w = wrap(i.q + "x " + String(i.n).toUpperCase(), W - val.length - 1);
    n(pad(w[0], val, W)); w.slice(1).forEach(x => n("   " + x));
    if (i.o) wrap(">> " + i.o, W - 3).forEach(x => n("   " + x));
    if (i.l) inv(c(">>> PRA LEVAR <<<"), false);
  }
  n("-".repeat(W)); g(pad("TOTAL", brl(tot(v.it)), G)); n(" "); n(" "); n(" ");
  return L;
}
function cupomHTML(L, escala = 1) {
  const peso = NOTA.negrito ? 700 : 400;
  const invertido = "background:#000;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;padding:2px 0;margin:2px 0";
  return L.map(([t, big, inv]) => `<div style="font-size:${(big ? NOTA.fonteGrande : NOTA.fonte) * escala}px;font-weight:${peso};line-height:1.25;${inv ? invertido : ""}">${esc(t) || "&nbsp;"}</div>`).join("");
}
function imprimir(v, re) {
  const L = cupom(v, re);
  $("#print").innerHTML = cupomHTML(L); $("#rc").innerHTML = cupomHTML(L, 0.85); ultima = v;
  $("#dlgT").firstChild.textContent = re ? "Comanda #" + String(v.n).padStart(3, "0") + " impressa de novo" : "Comanda #" + String(v.n).padStart(3, "0") + " enviada para a impressora";
  $("#dlg").classList.add("on"); $("#fechar").focus();
  setTimeout(() => { try { window.print(); } catch {} }, 50);
}
function fecharComanda(comImpressao) {
  $("#enviar").disabled = $("#salvar").disabled = true; $("#cmdMsg").textContent = "";
  const it = cmd.map(({ n, c, v, q, o, l }) => ({ n, c, v, q, o: o || "", ...(l ? { l: true } : {}) }));
  const ed = editando;
  const v = { n: ed ? ed.n : prox(), dia: ed ? ed.dia : isoDia(new Date()), it, total: tot(it), criadoPor: user.uid, criadoEm: be.agora() };
  // Editar = guardar uma versão nova e marcar a antiga como substituída (a antiga continua no banco).
  if (ed) { v.orig = ed.orig || ed.criadoEm; v.editadoDe = ed.id; }
  // Sem internet a venda fica guardada no aparelho e sobe sozinha quando a conexão voltar.
  be.add(COL_V, v).catch(err => toast(erro(err)));
  if (ed) be.update(COL_V, ed.id, { excluida: true, substituida: true, excluidaPor: user.uid, excluidaEm: be.agora() }).catch(err => toast(erro(err)));
  cmd = []; editando = null; rCmd();
  if (comImpressao) { imprimir({ ...v, criadoEm: null }); return; }
  ultima = { ...v, criadoEm: null };
  location.hash = "#vendas";
  toast("Comanda #" + String(v.n).padStart(3, "0") + (ed ? " alterada" : " salva (sem imprimir)"));
}
$("#enviar").addEventListener("click", () => fecharComanda(true));
$("#salvar").addEventListener("click", () => fecharComanda(false));
$("#fechar").addEventListener("click", () => $("#dlg").classList.remove("on"));
$("#reimp").addEventListener("click", () => ultima && imprimir(ultima, true));
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if ($("#dlgP").classList.contains("on")) fecharP(); else if ($("#dlg").classList.contains("on")) $("#fechar").click();
});

/* ================= vendas ================= */
// Comanda excluída não some do banco: fica marcada como "excluida" (dá pra recuperar pelo backup) e sai das contas.
const ativas = () => vendas.filter(v => !v.excluida);
function periodo() {
  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  if (per === "7") ini.setDate(ini.getDate() - 6);
  if (per === "mes") ini.setDate(1);
  if (per === "dia") {
    const [a, m, d] = (diaSel || isoDia(new Date())).split("-").map(Number);
    const i0 = new Date(a, m - 1, d).getTime(), i1 = new Date(a, m - 1, d + 1).getTime();
    return ativas().filter(v => { const t = quando(v); return t >= i0 && t < i1; }).sort((a, b) => quando(b) - quando(a));
  }
  return ativas().filter(v => per === "tudo" || quando(v) >= ini.getTime()).sort((a, b) => quando(b) - quando(a));
}
// Olhinho: os valores começam escondidos sempre que o app abre (o computador fica à vista no balcão).
let verValores = false;
const olho = c => verValores ? brl(c) : "R$ •••••";
function rOlho() {
  const b = $("#olho"); b.setAttribute("aria-pressed", verValores); b.title = b.ariaLabel = verValores ? "Esconder valores" : "Mostrar valores";
  b.innerHTML = verValores ? '<svg viewBox="0 0 24 24"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>';
}
$("#olho").addEventListener("click", () => { verValores = !verValores; rOlho(); rVendas(); });
function rVendas() {
  rOlho();
  const vs = periodo(), T = vs.reduce((a, v) => a + tot(v.it), 0);
  $("#kTot").textContent = olho(T); $("#kQtd").textContent = vs.length; $("#kTm").textContent = olho(vs.length ? T / vs.length : 0);
  const por = CATS.map(c => { let r = 0, q = 0; vs.forEach(v => (v.it || []).forEach(i => { if (i.c === c) { r += i.q * i.v; q += i.q; } })); return { c, r, q }; });
  const mx = Math.max(1, ...por.map(p => p.r));
  $("#cats").innerHTML = por.map(p => `<div class="cr"><b>${esc(p.c)}</b><div class="tr"><div style="width:${p.r / mx * 100}%;background:${COR[p.c]}"></div></div><span>${olho(p.r)}<small>${p.q} ${p.q === 1 ? "item" : "itens"}${T ? " · " + Math.round(p.r / T * 100) + "%" : ""}</small></span></div>`).join("");
  // Quadro: quantidade e valor de cada produto, separado por categoria, com total no fim.
  const prod = new Map();
  vs.forEach(v => (v.it || []).forEach(i => { const k = i.c + "|" + i.n, p = prod.get(k) || { c: i.c, n: i.n, q: 0, r: 0 }; p.q += i.q; p.r += i.q * i.v; prod.set(k, p); }));
  const lin = [...prod.values()], qT = lin.reduce((a, p) => a + p.q, 0);
  $("#pq").innerHTML = lin.length ? [...CATS, ...new Set(lin.map(p => p.c).filter(c => !CATS.includes(c)))].map(c => {
    const ps = lin.filter(p => p.c === c).sort((a, b) => b.q - a.q || a.n.localeCompare(b.n)); if (!ps.length) return "";
    const q = ps.reduce((a, p) => a + p.q, 0), r = ps.reduce((a, p) => a + p.r, 0);
    return `<tr class="pc"><td><span class="dot" style="background:${COR[c] || "#888"}"></span>${esc(c)}</td><td class="n">${q}</td><td class="n">${olho(r)}</td></tr>` + ps.map(p => `<tr><td class="pn">${esc(p.n)}</td><td class="n">${p.q}</td><td class="n">${olho(p.r)}</td></tr>`).join("");
  }).join("") + `<tr class="pt"><td>TOTAL</td><td class="n">${qT}</td><td class="n">${olho(T)}</td></tr>` : '<tr><td colspan="3" class="empty">Nenhuma venda neste período.</td></tr>';
  $("#vt").innerHTML = vs.length ? vs.slice(0, 60).map(v => {
    const d = new Date(quando(v));
    return `<tr><td>#${esc(String(v.n).padStart(3, "0"))}</td><td>${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</td><td>${(v.it || []).map(i => esc(i.q + "x " + i.n) + (i.l ? " <b class=\"lv\">PRA LEVAR</b>" : "")).join(", ")}</td><td class="n">${olho(tot(v.it))}</td><td class="acoes"><button class="rp" data-r="${esc(v.id)}">Imprimir de novo</button><button class="rp" data-e="${esc(v.id)}">Editar</button><button class="rp ex" data-x="${esc(v.id)}">Excluir</button></td></tr>`;
  }).join("") : '<tr><td colspan="5" class="empty">Nenhuma venda neste período.</td></tr>';
}
let diaSel = "";
$("#diaSel").max = isoDia(new Date());
$("#diaSel").addEventListener("click", e => { try { e.target.showPicker(); } catch {} });
$("#diaSel").addEventListener("change", e => {
  diaSel = e.target.value; if (!diaSel) return;
  const [a, m, d] = diaSel.split("-");
  $("#btnDia").firstChild.textContent = `Dia ${d}/${m}/${a}`;
  per = "dia"; for (const x of $("#per").children) x.setAttribute("aria-pressed", x.id === "btnDia"); rVendas();
});
$("#per").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || b.id === "btnDia") return; per = b.dataset.p;
  for (const x of $("#per").children) x.setAttribute("aria-pressed", x === b); rVendas();
});
$("#vt").addEventListener("click", e => {
  const b = e.target.closest("[data-e]"); if (!b) return;
  const v = vendas.find(z => z.id === b.dataset.e); if (!v) return;
  if (cmd.length && !editando) { toast("Termine ou limpe a comanda aberta antes de editar outra."); location.hash = "#comanda"; return; }
  editando = v;
  cmd = (v.it || []).map(i => ({ id: (cat.find(p => p.n === i.n && p.c === i.c) || {}).id || "", n: i.n, c: i.c, v: i.v, q: i.q, o: i.o || "", ...(i.l ? { l: true } : {}) }));
  location.hash = "#comanda"; rCmd();
});
$("#vt").addEventListener("click", async e => {
  const x = e.target.closest("[data-x]"); if (!x) return;
  const v = vendas.find(z => z.id === x.dataset.x); if (!v) return;
  if (x.dataset.ok !== "1") {
    x.dataset.ok = "1"; x.classList.add("conf"); x.textContent = "Tem certeza? Clique de novo";
    setTimeout(() => { if (x.isConnected) { x.dataset.ok = ""; x.classList.remove("conf"); x.textContent = "Excluir"; } }, 5000);
    return;
  }
  x.disabled = true;
  try { await be.update(COL_V, v.id, { excluida: true, excluidaPor: user.uid, excluidaEm: be.agora() }); toast("Comanda #" + String(v.n).padStart(3, "0") + " excluída"); }
  catch (err) { x.disabled = false; toast(erro(err)); }
});
$("#vt").addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (!b) return; const v = vendas.find(x => x.id === b.dataset.r); if (v) imprimir(v, true); });

/* ================= backup ================= */
function baixar(blob, nome) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
$("#bkXlsx").addEventListener("click", () => {
  const vs = ativas().sort((a, b) => quando(a) - quando(b));
  const linhasV = [["Comanda", "Data", "Hora", "Total (R$)", "Itens"]].concat(vs.map(v => { const d = new Date(quando(v)); return [v.n, d.toLocaleDateString("pt-BR"), d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }), tot(v.it) / 100, (v.it || []).map(i => i.q + "x " + i.n + (i.l ? " (PRA LEVAR)" : "")).join(", ")]; }));
  const linhasI = [["Comanda", "Data", "Produto", "Categoria", "Qtd", "Preço (R$)", "Subtotal (R$)", "Observação"]];
  vs.forEach(v => (v.it || []).forEach(i => linhasI.push([v.n, new Date(quando(v)).toLocaleDateString("pt-BR"), i.n, i.c, i.q, i.v / 100, i.q * i.v / 100, (i.o || "") + (i.l ? (i.o ? " · " : "") + "PRA LEVAR" : "")])));
  const linhasP = [["Produto", "Categoria", "Preço (R$)"]].concat([...cat].sort((a, b) => CATS.indexOf(a.c) - CATS.indexOf(b.c) || ordem(a, b)).map(p => [p.n, p.c, p.v / 100]));
  baixar(gerarXlsx([{ nome: "Vendas", linhas: linhasV }, { nome: "Itens vendidos", linhas: linhasI }, { nome: "Catálogo", linhas: linhasP }]), `pedidos-${isoDia(new Date())}.xlsx`);
});
$("#bkJson").addEventListener("click", async () => {
  try {
    const dados = { app: "pedidos-temperos-da-nona", geradoEm: new Date().toISOString(), produtos: await be.lerTudo(COL_P), vendas: await be.lerTudo(COL_V) };
    baixar(new Blob([JSON.stringify(be.paraJSON(dados), null, 1)], { type: "application/json" }), `pedidos-backup-${isoDia(new Date())}.json`);
  } catch (err) { toast("Não foi possível gerar o backup agora."); }
});

/* ================= catálogo ================= */
function rCat() {
  const f = document.activeElement; if (f && f.closest && f.closest("#tb")) return;
  $("#seed").hidden = cat.length > 0;
  const l = [...cat].sort((a, b) => CATS.indexOf(a.c) - CATS.indexOf(b.c) || ordem(a, b));
  $("#tb").innerHTML = l.length ? l.map(p => `<tr><td><input data-k="${esc(p.id)}" data-f="n" value="${esc(p.n)}" maxlength="80" aria-label="Nome do produto"></td>
  <td><select data-k="${esc(p.id)}" data-f="c" aria-label="Categoria">${CATS.map(c => `<option${c === p.c ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></td>
  <td class="p"><input data-k="${esc(p.id)}" data-f="v" inputmode="decimal" value="${(p.v / 100).toFixed(2).replace(".", ",")}" aria-label="Preço"></td>
  <td><button class="del" data-d="${esc(p.id)}">Remover</button></td></tr>`).join("") : '<tr><td colspan="4" class="empty">Nenhum produto ainda. Toque em "Carregar o cardápio atual" ou em "+ Novo produto".</td></tr>';
}
$("#tb").addEventListener("change", async e => {
  const k = e.target.dataset.k, f = e.target.dataset.f; if (!k) return;
  let val = e.target.value;
  if (f === "v") { val = centavos(val); if (val == null) { toast("Preço inválido"); return; } }
  else if (f === "n") { val = val.trim().slice(0, 80); if (!val) return; }
  try { await be.update(COL_P, k, { [f]: val }); } catch (err) { toast(erro(err)); }
});
$("#tb").addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement?.closest?.("#tb")) rCat(); }, 0));
$("#tb").addEventListener("click", async e => { const d = e.target.dataset.d; if (!d) return; try { await be.del(COL_P, d); toast("Produto removido"); } catch (err) { toast(erro(err)); } });
$("#add").addEventListener("click", () => abrirP(null));
$("#seed").addEventListener("click", async () => {
  if (cat.length) return;
  try { await be.gravarLote(CARDAPIO.map(([n, c, v], i) => [COL_P, "p" + pad2(i), { n, c, v, o: i }])); toast("Cardápio carregado"); }
  catch (err) { toast(erro(err)); }
});

/* ================= login ================= */
let modoCriar = false;
function setModo(criar) {
  modoCriar = criar;
  $("#authTitle").textContent = criar ? "Criar conta" : "Entrar";
  $("#authBtn").textContent = criar ? "Criar conta" : "Entrar";
  $("#authSwitch").textContent = criar ? "Já tenho conta. Entrar" : "Primeira vez? Criar conta";
  $("#a-senha").autocomplete = criar ? "new-password" : "current-password";
  $("#authMsg").textContent = "";
}
$("#authSwitch").addEventListener("click", () => setModo(!modoCriar));
$("#btnGoogle").addEventListener("click", async () => {
  $("#authMsg").textContent = ""; $("#btnGoogle").disabled = true;
  try { await be.entrarGoogle(); } catch (e) { $("#authMsg").textContent = authError(e); }
  finally { $("#btnGoogle").disabled = false; }
});
$("#authForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const email = $("#a-email").value.trim(), senha = $("#a-senha").value, msg = $("#authMsg");
  msg.className = "msg";
  if (!email || senha.length < 8) { msg.textContent = "Informe o e-mail e uma senha de pelo menos 8 caracteres."; return; }
  $("#authBtn").disabled = true; msg.textContent = "";
  try { modoCriar ? await be.criarConta(email, senha) : await be.entrar(email, senha); }
  catch (e) { msg.textContent = authError(e); }
  finally { $("#authBtn").disabled = false; }
});
$("#authReset").addEventListener("click", async () => {
  const email = $("#a-email").value.trim(), msg = $("#authMsg");
  if (!email) { msg.className = "msg"; msg.textContent = "Digite seu e-mail acima e toque de novo em Esqueci minha senha."; return; }
  try { await be.resetSenha(email); msg.className = "msg ok"; msg.textContent = "Se existir conta com esse e-mail, enviamos um link para criar nova senha."; }
  catch (e) { msg.className = "msg"; msg.textContent = authError(e); }
});
$("#vDone").addEventListener("click", async () => {
  const u = await be.recarregar();
  if (u && u.emailVerified) entrar(u); else $("#vMsg").textContent = "Ainda não aparece como confirmado. Toque no link do e-mail e tente de novo.";
});
$("#vResend").addEventListener("click", async () => { try { await be.reenviar(); $("#vMsg").textContent = "E-mail reenviado."; } catch (e) { $("#vMsg").textContent = authError(e); } });
for (const b of ["#vOut", "#dOut", "#btnOut"]) $(b).addEventListener("click", () => be.sair());

function pararTudo() { unsubs.forEach(f => { try { f(); } catch {} }); unsubs = []; ready = false; cat = []; vendas = []; }
function entrar(u) {
  user = u;
  if (!DONOS.includes(u.email)) { $("#deniedEmail").textContent = u.email; show("#v-denied"); return; }
  $("#who").textContent = "Conectado como " + u.email;
  ready = true; ir();
  let gP = false, gV = false;
  const timer = setTimeout(() => setSync("warn", "Sem internet: as vendas ficam guardadas no aparelho e sobem quando voltar"), 10000);
  const ok = m => { if (m.pending) setSync("busy", "Salvando…"); else if (!m.fromCache && gP && gV) { clearTimeout(timer); setSync("ok", "Sincronizado"); } };
  const parou = e => { clearTimeout(timer); setSync("warn", e && e.code === "permission-denied" ? "Sem permissão no banco de dados" : "Sincronização parada. Recarregue a página."); };
  unsubs.push(be.watchCol(COL_P, (docs, m) => { cat = docs; if (!m.fromCache) gP = true; ok(m); render(); }, parou));
  unsubs.push(be.watchCol(COL_V, (docs, m) => { vendas = docs; if (!m.fromCache) gV = true; ok(m); render(); }, parou));
}

be = await criarBackend(CFG.firebaseConfig);
be.resultadoRedirect().catch(e => { $("#authMsg").textContent = authError(e); });
be.onUser(u => {
  pararTudo();
  if (!u) { show("#v-auth"); return; }
  if (!u.emailVerified) { $("#vEmail").textContent = u.email; $("#vMsg").textContent = ""; show("#v-verify"); return; }
  entrar(u);
});

/* ================= instalação (PWA) ================= */
let promptInstalar = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; $("#btnInstall").hidden = false; });
$("#btnInstall").addEventListener("click", async () => { if (!promptInstalar) return; promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $("#btnInstall").hidden = true; });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
