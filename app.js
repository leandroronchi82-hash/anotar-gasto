// Anotar gasto — guarda anotações no próprio celular (localStorage) e gera um
// arquivo/texto pra importar no app Financeiro do computador. Nada sai do
// aparelho por conta própria: só o que o usuário manda pela tela de compartilhar.
"use strict";

const CHAVE = "anotar-gasto-v1";
const CHAVE_LOCAL = "anotar-gasto-usar-local";
const DIAS_GUARDAR_ENVIADAS = 30;
const FORMATO = "financeiro-anotacoes";

const $ = (id) => document.getElementById(id);
let itens = [];
let editandoId = null;

/* ------------------------------------------------------------ armazenamento */

function carregar() {
  try {
    const bruto = localStorage.getItem(CHAVE);
    const dados = bruto ? JSON.parse(bruto) : null;
    itens = dados && Array.isArray(dados.itens) ? dados.itens : [];
  } catch (e) {
    itens = [];
  }
  // anotações já enviadas há mais de 30 dias saem sozinhas (as não enviadas nunca)
  const corte = Date.now() - DIAS_GUARDAR_ENVIADAS * 86400000;
  const antes = itens.length;
  itens = itens.filter((i) => !i.enviado_em || i.enviado_em > corte);
  if (itens.length !== antes) persistir();
}

function persistir() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ versao: 1, itens }));
    return true;
  } catch (e) {
    mostrarMsg("Não consegui guardar no celular (sem espaço ou armazenamento bloqueado). Exporte agora!", true);
    return false;
  }
}

/* ------------------------------------------------------------------- utilidades */

const p2 = (n) => String(n).padStart(2, "0");

function dataHoraLocal(d = new Date()) {
  return {
    data: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`,
    hora: `${p2(d.getHours())}:${p2(d.getMinutes())}`,
  };
}

function novoId() {
  if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const aleatorio = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${Date.now().toString(36)}-${aleatorio}`;
}

// "45,90" | "1.234,56" | "45.9" | "R$ 12" -> número (ou null se não der pra entender)
function lerValor(texto) {
  let s = String(texto || "").replace(/R\$|\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100) / 100;
  return n > 0 && n < 1e9 ? n : null;
}

// "Falar tudo": separa o valor e o que foi a partir de uma frase ditada,
// ex.: "gastei 50 reais no mercado" -> { valor: 50, descricao: "Mercado" }
function interpretarFrase(frase) {
  // o ditado do iPhone escreve "23 e 50" como horário (23h50 ou 23:50): aqui é dinheiro
  const texto = String(frase || "").trim().replace(/[.!?;]+$/, "")
    .replace(/(\d+)\s*(?:h|:)\s*(\d{2})(?!\d)/gi, "$1,$2");
  const NUM = "(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";
  const MIL = "(?:\\s*(mil)\\b(?:\\s+e\\s+(\\d{1,3})(?!\\d))?)?";
  const CENTAVOS = "(?:\\s+e\\s+(\\d{1,2})(?!\\d)(?:\\s*centavos?)?)?";
  const MOEDA = "(?:reais|real|contos?)";
  const montar = (m, num, mil, resto, cent) => {
    let v = lerValor(num);
    if (v === null) return null;
    if (mil) v = v * 1000 + Number(resto || 0);
    if (cent) v += Number(cent) / 100;
    return { valor: Math.round(v * 100) / 100, inicio: m.index, fim: m.index + m[0].length };
  };
  const tentar = (padrao, ler) => {
    const m = new RegExp(padrao, "i").exec(texto);
    return m ? ler(m) : null;
  };
  let achado =
    // R$ 35 | R$ 35 e 90 | 2 mil reais | 35 reais e 90 centavos
    tentar("R\\$\\s*" + NUM + MIL + CENTAVOS, (m) => montar(m, m[1], m[2], m[3], m[4]))
    || tentar(NUM + MIL + "\\s*" + MOEDA + "\\b" + CENTAVOS, (m) => montar(m, m[1], m[2], m[3], m[4]))
    || tentar("\\bmil\\s+reais\\b", (m) => montar(m, "1000"))
    || tentar("(\\d{1,2})\\s*centavos?\\b", (m) => montar(m, "0," + m[1].padStart(2, "0")))
    // 23 e 50 | 12,50
    || tentar("(\\d+)\\s+e\\s+(\\d{2})(?!\\d)", (m) => montar(m, m[1], null, null, m[2]))
    || tentar("(\\d{1,3}(?:\\.\\d{3})*,\\d{1,2}|\\d+[.,]\\d{1,2})(?!\\d)", (m) => montar(m, m[1]));
  if (!achado) {
    // sem "reais" nem centavos: vale o último número da frase
    const todos = [...texto.matchAll(new RegExp(NUM + MIL, "gi"))];
    const m = todos[todos.length - 1];
    if (m) achado = montar(m, m[1], m[2], m[3]);
  }
  let resto = achado ? texto.slice(0, achado.inicio) + " " + texto.slice(achado.fim) : texto;
  resto = resto.replace(/[,;:]+/g, " ").replace(/\s+/g, " ").trim();
  const sobraInicio = /^(?:(?:eu|gastei|paguei|comprei|deu|foi|de|do|da|no|na|nos|nas|em|com|um|uma|o|a)(?:\s+|$))+/i;
  const sobraFim = /(?:(?:^|\s+)(?:por|de|deu|foi|custou|no valor|valor|em|no|na|com))+$/i;
  resto = resto.replace(sobraInicio, "").replace(sobraFim, "").trim();
  return {
    valor: achado ? achado.valor : null,
    descricao: (resto.charAt(0).toUpperCase() + resto.slice(1)).slice(0, 120),
  };
}

function aoFalar() {
  const texto = $("frase").value;
  const lido = interpretarFrase(texto);
  $("valor").value = lido.valor === null ? "" : lido.valor.toFixed(2).replace(".", ",");
  $("descricao").value = lido.descricao;
  mostrarErro("");
}

const moeda = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso) => iso.split("-").reverse().join("/");

function mostrarMsg(texto, erro = false) {
  const el = $("msg");
  el.textContent = texto;
  el.classList.toggle("erro", erro);
  el.hidden = !texto;
}

function mostrarErro(texto) {
  const el = $("erro");
  el.textContent = texto || "";
  el.hidden = !texto;
}

/* ---------------------------------------------------------------------- lista */

function render() {
  const lista = $("lista");
  lista.innerHTML = "";
  const ordenados = [...itens].sort((a, b) => b.criado_em - a.criado_em);
  for (const i of ordenados) {
    const li = document.createElement("li");

    const info = document.createElement("div");
    const topo = document.createElement("div");
    const valor = document.createElement("span");
    valor.className = "item-valor";
    valor.textContent = moeda(i.valor);
    topo.append(valor, " ", i.descricao || "(sem descrição)");
    const meta = document.createElement("div");
    meta.className = "item-meta";
    meta.textContent = `${dataBr(i.data)} às ${i.hora}${i.lat != null ? " · com local" : ""}`;
    info.append(topo, meta);
    if (i.enviado_em) {
      const selo = document.createElement("div");
      selo.className = "selo";
      selo.textContent = `exportada em ${new Date(i.enviado_em).toLocaleDateString("pt-BR")}`;
      info.append(selo);
    }

    const acoes = document.createElement("div");
    acoes.className = "item-acoes";
    const bEditar = document.createElement("button");
    bEditar.type = "button";
    bEditar.className = "secundario pequeno";
    bEditar.textContent = "Editar";
    bEditar.addEventListener("click", () => iniciarEdicao(i.id));
    const bExcluir = document.createElement("button");
    bExcluir.type = "button";
    bExcluir.className = "secundario pequeno";
    bExcluir.textContent = "Excluir";
    bExcluir.addEventListener("click", () => excluir(i.id));
    acoes.append(bEditar, bExcluir);

    li.append(info, acoes);
    lista.append(li);
  }
  const pendentes = itens.filter((i) => !i.enviado_em).length;
  $("vazio").hidden = itens.length > 0;
  $("contagem").textContent = itens.length ? `(${itens.length})` : "";
  $("resumo").textContent = pendentes
    ? `${pendentes} ${pendentes === 1 ? "anotação aguardando" : "anotações aguardando"} exportação`
    : "Tudo exportado";
}

/* ------------------------------------------------------------------ formulário */

function limparFormulario() {
  $("frase").value = "";
  $("valor").value = "";
  $("descricao").value = "";
  editandoId = null;
  $("salvar").textContent = "Salvar";
  $("cancelar-edicao").hidden = true;
  mostrarErro("");
}

function iniciarEdicao(id) {
  const item = itens.find((i) => i.id === id);
  if (!item) return;
  editandoId = id;
  $("frase").value = "";
  $("valor").value = item.valor.toFixed(2).replace(".", ",");
  $("descricao").value = item.descricao || "";
  $("salvar").textContent = "Salvar alteração";
  $("cancelar-edicao").hidden = false;
  mostrarErro("");
  window.scrollTo({ top: 0, behavior: "smooth" });
  $("valor").focus();
}

function excluir(id) {
  const item = itens.find((i) => i.id === id);
  if (!item) return;
  const aviso = item.enviado_em ? "Excluir só daqui do celular?" : "Esta anotação ainda não foi exportada. Excluir mesmo?";
  if (!window.confirm(`${moeda(item.valor)} ${item.descricao || ""}\n\n${aviso}`)) return;
  itens = itens.filter((i) => i.id !== id);
  if (editandoId === id) limparFormulario();
  persistir();
  render();
}

function capturarLocal(id) {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const item = itens.find((i) => i.id === id);
      if (!item) return;
      item.lat = Math.round(pos.coords.latitude * 1e6) / 1e6;
      item.lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
      persistir();
      render();
    },
    () => { /* sem permissão ou sem sinal: a anotação já está salva, só fica sem local */ },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
  );
}

function aoSalvar(ev) {
  ev.preventDefault();
  const valor = lerValor($("valor").value);
  if (valor === null) {
    mostrarErro("Digite um valor maior que zero, por exemplo 45,90.");
    return;
  }
  const descricao = $("descricao").value.trim().slice(0, 120);

  if (editandoId) {
    const item = itens.find((i) => i.id === editandoId);
    if (item) {
      item.valor = valor;
      item.descricao = descricao;
      item.enviado_em = null; // mudou depois de exportar: volta pra "aguardando"
    }
    limparFormulario();
  } else {
    const { data, hora } = dataHoraLocal();
    const item = { id: novoId(), valor, descricao, data, hora, lat: null, lng: null, criado_em: Date.now(), enviado_em: null };
    itens.push(item);
    limparFormulario();
    if ($("usar-local").checked) capturarLocal(item.id);
  }
  persistir();
  render();
  mostrarMsg("");
  $("valor").focus();
}

/* -------------------------------------------------------------------- exportação */

function montarTexto() {
  const lista = [...itens].sort((a, b) => a.criado_em - b.criado_em).map((i) => ({
    id: i.id, valor: i.valor, descricao: i.descricao || "", data: i.data, hora: i.hora,
    lat: i.lat, lng: i.lng,
  }));
  return JSON.stringify({ formato: FORMATO, versao: 1, exportado_em: new Date().toISOString(), itens: lista });
}

function marcarEnviadas() {
  const agora = Date.now();
  for (const i of itens) if (!i.enviado_em) i.enviado_em = agora;
  persistir();
  render();
  mostrarMsg("Pronto. Se a mensagem não chegar a ser enviada, é só exportar de novo — o computador ignora as repetidas.");
}

function semAnotacoes() {
  if (itens.length) return false;
  mostrarMsg("Não há anotações pra exportar.", true);
  return true;
}

async function exportarArquivo() {
  if (semAnotacoes()) return;
  const texto = montarTexto();
  const { data, hora } = dataHoraLocal();
  const nome = `anotacoes-${data.replace(/-/g, "")}-${hora.replace(":", "")}.txt`;
  let arquivo;
  try { arquivo = new File([texto], nome, { type: "text/plain" }); } catch (e) { arquivo = null; }
  if (arquivo && navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], title: "Anotações de gastos" });
      marcarEnviadas();
    } catch (e) {
      if (e && e.name !== "AbortError") mostrarMsg("Não consegui abrir o compartilhamento do arquivo. Tente \"Compartilhar como texto\".", true);
    }
    return;
  }
  mostrarMsg("Este aparelho não compartilha arquivos por aqui. Use \"Compartilhar como texto\" ou \"Copiar texto\".", true);
}

async function exportarTexto() {
  if (semAnotacoes()) return;
  if (!navigator.share) {
    mostrarMsg("Este aparelho não tem a tela de compartilhar. Use \"Copiar texto\".", true);
    return;
  }
  try {
    await navigator.share({ text: montarTexto() });
    marcarEnviadas();
  } catch (e) {
    if (e && e.name !== "AbortError") mostrarMsg("Não consegui abrir o compartilhamento. Use \"Copiar texto\".", true);
  }
}

async function copiarTexto() {
  if (semAnotacoes()) return;
  const texto = montarTexto();
  let copiou = false;
  try {
    await navigator.clipboard.writeText(texto);
    copiou = true;
  } catch (e) {
    const area = document.createElement("textarea");
    area.value = texto;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    try { copiou = document.execCommand("copy"); } catch (e2) { copiou = false; }
    area.remove();
  }
  if (copiou) {
    marcarEnviadas();
    mostrarMsg("Texto copiado. Cole numa mensagem (WhatsApp, e-mail) e mande para você mesmo.");
  } else {
    mostrarMsg("Não consegui copiar.", true);
  }
}

/* -------------------------------------------------------------------------- início */

function iniciar() {
  carregar();
  try { $("usar-local").checked = localStorage.getItem(CHAVE_LOCAL) !== "0"; } catch (e) { /* segue com o padrão */ }
  $("usar-local").addEventListener("change", () => {
    try { localStorage.setItem(CHAVE_LOCAL, $("usar-local").checked ? "1" : "0"); } catch (e) { /* só uma preferência */ }
  });
  $("form").addEventListener("submit", aoSalvar);
  $("frase").addEventListener("input", aoFalar);
  $("frase").addEventListener("change", () => {
    if ($("frase").value.trim() && !$("valor").value) mostrarErro("Não achei o valor. Fale, por exemplo: mercado 50 reais.");
  });
  // o "OK" do teclado só fecha o teclado, pra conferir antes de salvar
  $("frase").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); $("frase").blur(); }
  });
  $("cancelar-edicao").addEventListener("click", limparFormulario);
  $("exportar-arquivo").addEventListener("click", exportarArquivo);
  $("exportar-texto").addEventListener("click", exportarTexto);
  $("copiar-texto").addEventListener("click", copiarTexto);

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const instalado = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  $("instalar").hidden = !(ios && !instalado);

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  render();
}

iniciar();
