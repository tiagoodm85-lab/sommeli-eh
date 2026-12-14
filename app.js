// app.js — Lógica Principal do Sommeli-eh (Fase 4B - Etapa 4.5 + Banner PWA)

import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged
} from "./firebase-config.js";

import {
  abrirBancoLocal,
  setUsuarioCloud,
  setSyncStatusListener,
  normalizarRegistroBebida,
  salvarBebida,
  listarBebidas,
  buscarBebidaPorId,
  excluirBebida,
  sincronizarComNuvem,
  comprimirImagem,
  exportarBackupJson,
  importarBackupJsonMesclar
} from "./storage.js";

import {
  LIMIAR_APRENDIZADO_AUTOMATICO,
  obterPreferenciasOnboarding,
  salvarPreferenciasOnboarding,
  construirPerfilPaladar,
  calcularPalateMatch,
  calcularResumoEstatistico
} from "./palate-engine.js";

import { extrairDadosBebida } from "./lcbo-parser.js";
import { inicializarInstalacaoPWA } from "./pwa-install.js";

const SESSION_ONBOARDING_DISMISS = "sommeli_onboarding_dismissed";

// Estado global da aplicação
let catalogoAtual = [];
let filtroChipAtivo = "todos";
let termoBuscaAtual = "";
let fotoBase64Atual = "";
let usuarioLogado = null;

// ============================================================================
// 1. INICIALIZAÇÃO & LISTENERS
// ============================================================================

document.addEventListener("DOMContentLoaded", async () => {
  await abrirBancoLocal();
  inicializarInstalacaoPWA(mostrarToast);
  configurarNavegacao();
  configurarMonitorSync();
  configurarAutenticacao();
  configurarMicroOnboarding();
  configurarFormulario();
  configurarCatalogo();
  configurarSugestoes();
  configurarPerfilBackup();
  configurarModal();

  await recarregarCatalogo();
  processarParametrosEntradaUrl();
});

// ============================================================================
// 2. AUTENTICAÇÃO GOOGLE & SINCRONIZAÇÃO EM NUVEM
// ============================================================================

function configurarMonitorSync() {
  const badge = document.getElementById("cloud-status-badge");
  const badgeText = document.getElementById("cloud-status-text");
  const detailMsg = document.getElementById("sync-detail-msg");

  setSyncStatusListener(({ estado, mensagem }) => {
    if (!badge || !badgeText) return;

    badge.classList.remove("status-local", "status-syncing", "status-synced", "status-error");

    if (estado === "syncing") {
      badge.classList.add("status-syncing");
      badgeText.textContent = "Sincronizando...";
    } else if (estado === "synced") {
      badge.classList.add("status-synced");
      badgeText.textContent = "Nuvem Ativa";
    } else if (estado === "error") {
      badge.classList.add("status-error");
      badgeText.textContent = "Erro Sync";
    } else {
      badge.classList.add("status-local");
      badgeText.textContent = usuarioLogado ? "Offline" : "Local";
    }

    if (detailMsg && mensagem) {
      detailMsg.textContent = mensagem;
    }
  });

  window.addEventListener("online", async () => {
    if (usuarioLogado) {
      await executarSincronizacao(usuarioLogado, false);
    }
  });

  window.addEventListener("offline", () => {
    badge?.classList.remove("status-synced", "status-syncing");
    badge?.classList.add("status-local");
    if (badgeText) badgeText.textContent = "Offline";
  });
}

function configurarAutenticacao() {
  const btnLogin = document.getElementById("btn-login-google");
  const btnLogout = document.getElementById("btn-logout-google");
  const btnSyncNow = document.getElementById("btn-sync-now");

  getRedirectResult(auth).catch((err) => {
    console.warn("Aviso no retorno de redirect:", err);
  });

  btnLogin?.addEventListener("click", async () => {
    try {
      btnLogin.disabled = true;
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (err.code === "auth/popup-blocked" || err.code === "auth/cancelled-popup-request") {
        await signInWithRedirect(auth, googleProvider);
      } else {
        console.error("Erro ao autenticar com Google:", err);
        mostrarToast("Não foi possível entrar com Google. Verifique a conexão.");
      }
    } finally {
      btnLogin.disabled = false;
    }
  });

  btnLogout?.addEventListener("click", async () => {
    try {
      await signOut(auth);
      mostrarToast("Você saiu da conta. Seus dados locais permanecem salvos.");
    } catch (err) {
      console.error("Erro ao sair:", err);
      mostrarToast("Erro ao encerrar sessão.");
    }
  });

  btnSyncNow?.addEventListener("click", async () => {
    if (!usuarioLogado) return;
    await executarSincronizacao(usuarioLogado, true);
  });

  onAuthStateChanged(auth, async (user) => {
    usuarioLogado = user || null;
    setUsuarioCloud(usuarioLogado);
    atualizarUIPerfilAuth(usuarioLogado);

    if (usuarioLogado) {
      await executarSincronizacao(usuarioLogado, false);
    } else {
      const badge = document.getElementById("cloud-status-badge");
      const badgeText = document.getElementById("cloud-status-text");
      if (badge && badgeText) {
        badge.className = "status-pill status-local";
        badgeText.textContent = "Local";
      }
    }
  });
}

function atualizarUIPerfilAuth(user) {
  const boxOut = document.getElementById("auth-logged-out");
  const boxIn = document.getElementById("auth-logged-in");
  const avatar = document.getElementById("user-avatar");
  const displayName = document.getElementById("user-display-name");
  const email = document.getElementById("user-email");

  if (user) {
    boxOut?.classList.add("hidden");
    boxIn?.classList.remove("hidden");

    if (displayName) displayName.textContent = user.displayName || "Usuário Sommeli-eh";
    if (email) email.textContent = user.email || "";

    if (avatar) {
      if (user.photoURL) {
        avatar.src = user.photoURL;
        avatar.classList.remove("hidden");
      } else {
        avatar.classList.add("hidden");
      }
    }
  } else {
    boxIn?.classList.add("hidden");
    boxOut?.classList.remove("hidden");
  }
}

async function executarSincronizacao(user, exibirToastFinal = false) {
  try {
    const res = await sincronizarComNuvem(user);
    await recarregarCatalogo();

    if (exibirToastFinal || res.enviados > 0 || res.baixados > 0) {
      mostrarToast(`Nuvem sincronizada! (${res.enviados} enviados, ${res.baixados} recebidos)`);
    }
  } catch (err) {
    if (exibirToastFinal) {
      mostrarToast("Falha ao sincronizar. Tente novamente em instantes.");
    }
  }
}

// ============================================================================
// 3. MICRO-ONBOARDING DE PALADAR (COLD START < 5 AVALIAÇÕES QUALIFICADAS)
// ============================================================================

function configurarMicroOnboarding() {
  const chips = document.querySelectorAll(".onb-cat-chip");
  const btnSalvar = document.getElementById("btn-salvar-onboarding");
  const btnFechar = document.getElementById("btn-fechar-onboarding-topo");
  const btnReabrir = document.getElementById("btn-reabrir-onboarding");

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      chip.classList.toggle("selected");
    });
  });

  btnFechar?.addEventListener("click", () => {
    sessionStorage.setItem(SESSION_ONBOARDING_DISMISS, "1");
    document.getElementById("onboarding-paladar-card")?.classList.add("hidden");
  });

  btnReabrir?.addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_ONBOARDING_DISMISS);
    preencherFormOnboarding();
    ativarAba("tab-catalogo");
    const card = document.getElementById("onboarding-paladar-card");
    card?.classList.remove("hidden");
    card?.scrollIntoView({ behavior: "smooth" });
  });

  btnSalvar?.addEventListener("click", () => {
    const dulcorPreferido = document.getElementById("onb-dulcor")?.value || "";
    const abvMaxVal = document.getElementById("onb-abv-max")?.value || "";
    const categoriasPreferidas = [...document.querySelectorAll(".onb-cat-chip.selected")]
      .map((c) => c.dataset.cat)
      .filter(Boolean);

    salvarPreferenciasOnboarding({
      dulcorPreferido,
      abvMaxRef: abvMaxVal !== "" ? parseFloat(abvMaxVal) : null,
      categoriasPreferidas
    });

    document.getElementById("onboarding-paladar-card")?.classList.add("hidden");
    renderizarCatalogo();
    atualizarEstatisticasPerfil();
    mostrarToast("Preferências de paladar salvas!");
  });

  preencherFormOnboarding();
}

function preencherFormOnboarding() {
  const prefs = obterPreferenciasOnboarding();
  const selDulcor = document.getElementById("onb-dulcor");
  const inpAbv = document.getElementById("onb-abv-max");

  if (selDulcor) selDulcor.value = prefs.dulcorPreferido || "";
  if (inpAbv) inpAbv.value = prefs.abvMaxRef !== null ? prefs.abvMaxRef : "";

  document.querySelectorAll(".onb-cat-chip").forEach((chip) => {
    const cat = chip.dataset.cat;
    chip.classList.toggle("selected", prefs.categoriasPreferidas.includes(cat));
  });
}

function atualizarVisibilidadeOnboarding() {
  const card = document.getElementById("onboarding-paladar-card");
  if (!card) return;

  const perfil = construirPerfilPaladar(catalogoAtual);
  const dispensado = sessionStorage.getItem(SESSION_ONBOARDING_DISMISS) === "1";

  if (!perfil.modoAprendizadoAtivo && !perfil.onboarding.configurado && !dispensado) {
    card.classList.remove("hidden");
  } else {
    card.classList.add("hidden");
  }
}

// ============================================================================
// 4. INGESTÃO EXTERNA: WEB SHARE TARGET, BOOKMARKLET & LINKS COMPARTILHADOS
// ============================================================================

function processarParametrosEntradaUrl() {
  const params = new URLSearchParams(window.location.search);
  if ([...params.keys()].length === 0) return;

  // 1. Web Share Target (Mobile Android/iOS compartilhando do navegador/app LCBO)
  const shareTitle = params.get("share_title") || "";
  const shareText = params.get("share_text") || "";
  const shareUrl = params.get("share_url") || "";

  if (shareTitle || shareText || shareUrl) {
    const combinado = [shareTitle, shareText, shareUrl].filter(Boolean).join("\n");
    resetarFormulario();
    document.getElementById("origem_ingestao").value = "lcbo_link";
    document.getElementById("is-wishlist").checked = true;
    const txtAssist = document.getElementById("texto-assistido-lcbo");
    if (txtAssist) txtAssist.value = combinado;

    aplicarExtracaoTexto(combinado, false);
    ativarAba("tab-cadastro");
    mostrarToast("Link/ficha recebida! Confira e salve na Wishlist ou Catálogo.");
    window.history.replaceState({}, document.title, window.location.pathname);
    return;
  }

  // 2. Bookmarklet Desktop ou Link Compartilhado entre Contas (?nome=...&indicado_por=...)
  if (params.has("nome") || params.has("lcbo_sku") || params.has("bm") || params.has("indicacao")) {
    resetarFormulario();

    const origem = params.get("origem_ingestao") || (params.has("bm") ? "lcbo_link" : "manual");
    document.getElementById("origem_ingestao").value = origem;
    document.getElementById("lcbo_sku").value = params.get("lcbo_sku") || "";
    document.getElementById("indicado_por").value = params.get("indicado_por") || "";

    if (params.get("nome")) document.getElementById("nome").value = params.get("nome");
    if (params.get("marca")) document.getElementById("marca").value = params.get("marca");
    if (params.get("categoria")) document.getElementById("categoria").value = params.get("categoria");
    if (params.get("dulcor")) document.getElementById("dulcor").value = params.get("dulcor");
    if (params.get("acucarGPorL")) document.getElementById("acucarGPorL").value = params.get("acucarGPorL");
    if (params.get("abv")) document.getElementById("abv").value = params.get("abv");
    if (params.get("volumeMl")) document.getElementById("volumeMl").value = params.get("volumeMl");
    if (params.get("preco")) document.getElementById("preco").value = params.get("preco");
    if (params.get("notasSensoriais")) {
      document.getElementById("notasSensoriais").value = params.get("notasSensoriais");
    }

    // Por padrão, links importados de fora entram marcados como Quero Provar (Wishlist)
    document.getElementById("is-wishlist").checked = true;

    ativarAba("tab-cadastro");
    const quemIndicou = params.get("indicado_por");
    mostrarToast(
      quemIndicou
        ? `Indicação de ${quemIndicou} carregada! Toque em Salvar.`
        : "Dados da bebida importados! Revise e toque em Salvar."
    );
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

// ============================================================================
// 5. NAVEGAÇÃO ENTRE ABAS
// ============================================================================

function configurarNavegacao() {
  const navBtns = document.querySelectorAll(".nav-btn");
  navBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.target;
      ativarAba(targetId);
    });
  });
}

function ativarAba(targetId) {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.target === targetId);
  });

  document.querySelectorAll(".tab-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === targetId);
  });

  if (targetId === "tab-perfil") {
    atualizarEstatisticasPerfil();
  }
}

// ============================================================================
// 6. FORMULÁRIO DE CADASTRO E EDIÇÃO (CAMPOS VAZIOS POR PADRÃO)
// ============================================================================

function aplicarExtracaoTexto(bruto, exibirAvisoVazio = true) {
  const dados = extrairDadosBebida(bruto);
  if (dados.detectados.length === 0) {
    if (exibirAvisoVazio) {
      mostrarToast("Não foi possível identificar campos no texto colado.");
    }
    return false;
  }

  if (dados.nome && !document.getElementById("nome").value.trim()) {
    document.getElementById("nome").value = dados.nome;
  }
  if (dados.marca && !document.getElementById("marca").value.trim()) {
    document.getElementById("marca").value = dados.marca;
  }
  if (dados.lcbo_sku) {
    document.getElementById("lcbo_sku").value = dados.lcbo_sku;
    document.getElementById("origem_ingestao").value = "lcbo_link";
  }
  if (dados.categoria) {
    document.getElementById("categoria").value = dados.categoria;
  }
  if (dados.dulcor) {
    document.getElementById("dulcor").value = dados.dulcor;
  }
  if (dados.acucarGPorL !== null) {
    document.getElementById("acucarGPorL").value = dados.acucarGPorL;
  }
  if (dados.abv !== null) {
    document.getElementById("abv").value = dados.abv;
  }
  if (dados.volumeMl !== null) {
    document.getElementById("volumeMl").value = dados.volumeMl;
  }
  if (dados.preco !== null) {
    document.getElementById("preco").value = dados.preco.toFixed(2);
  }
  if (dados.notasSensoriais && !document.getElementById("notasSensoriais").value.trim()) {
    document.getElementById("notasSensoriais").value = dados.notasSensoriais;
  }

  mostrarToast(`Preenchido: ${dados.detectados.join(", ")}!`);
  return true;
}

function configurarFormulario() {
  const form = document.getElementById("form-bebida");
  const inputFoto = document.getElementById("input-foto");
  const btnRemoverFoto = document.getElementById("btn-remover-foto");
  const btnLimpar = document.getElementById("btn-limpar-form");
  const btnCancelarEdicao = document.getElementById("btn-cancelar-edicao");

  const btnExtrairAssistido = document.getElementById("btn-extrair-assistido");
  const btnColarClipboard = document.getElementById("btn-colar-clipboard");
  const txtAssistido = document.getElementById("texto-assistido-lcbo");
  const chkWishlist = document.getElementById("is-wishlist");
  const selAvaliacao = document.getElementById("avaliacao");

  // Se o usuário escolher uma nota em estrelas, desmarca automaticamente "Ainda não provei"
  selAvaliacao?.addEventListener("change", () => {
    if (selAvaliacao.value !== "" && chkWishlist?.checked) {
      chkWishlist.checked = false;
    }
  });

  // Botão 1-toque para colar da área de transferência e extrair na hora
  btnColarClipboard?.addEventListener("click", async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        mostrarToast("Seu navegador exige colar manualmente na caixa abaixo.");
        txtAssistido?.focus();
        return;
      }
      const texto = await navigator.clipboard.readText();
      if (!texto || !texto.trim()) {
        mostrarToast("Área de transferência vazia.");
        return;
      }
      if (txtAssistido) txtAssistido.value = texto;
      aplicarExtracaoTexto(texto, true);
    } catch (err) {
      console.warn("Permissão de leitura de clipboard negada:", err);
      mostrarToast("Toque na caixa abaixo e selecione 'Colar'.");
      txtAssistido?.focus();
    }
  });

  btnExtrairAssistido?.addEventListener("click", () => {
    const bruto = txtAssistido?.value || "";
    if (!bruto.trim()) {
      mostrarToast("Cole o texto ou link da bebida antes de extrair.");
      return;
    }
    aplicarExtracaoTexto(bruto, true);
  });

  inputFoto?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      mostrarToast("Comprimindo imagem...");
      fotoBase64Atual = await comprimirImagem(file, 800, 0.72);
      exibirPreviaFoto(fotoBase64Atual);
    } catch (err) {
      console.error("Erro ao processar foto:", err);
      mostrarToast("Erro ao processar a foto.");
    }
  });

  btnRemoverFoto?.addEventListener("click", () => {
    limparFotoFormulario();
  });

  btnLimpar?.addEventListener("click", () => {
    resetarFormulario();
    mostrarToast("Campos limpos.");
  });

  btnCancelarEdicao?.addEventListener("click", () => {
    resetarFormulario();
    ativarAba("tab-catalogo");
  });

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const idExistente = document.getElementById("bebida-id").value.trim();
    const nome = document.getElementById("nome").value.trim();
    const categoria = document.getElementById("categoria").value;

    if (!nome || !categoria) {
      mostrarToast("Preencha pelo menos o Nome e a Categoria.");
      return;
    }

    const avaliacaoVal = document.getElementById("avaliacao").value;
    const acucarVal = document.getElementById("acucarGPorL").value;
    const abvVal = document.getElementById("abv").value;
    const volumeVal = document.getElementById("volumeMl").value;
    const precoVal = document.getElementById("preco").value;
    const vezesVal = document.getElementById("vezesComprado").value;
    const isWishlist = Boolean(document.getElementById("is-wishlist").checked) && avaliacaoVal === "";

    let registroAnterior = null;
    if (idExistente) {
      registroAnterior = await buscarBebidaPorId(idExistente);
    }

    const bebidaObj = normalizarRegistroBebida({
      id: idExistente || undefined,
      dataCadastro: registroAnterior?.dataCadastro || new Date().toISOString(),
      status: isWishlist ? "wishlist" : "experimentada",
      lcbo_sku: document.getElementById("lcbo_sku").value.trim(),
      origem_ingestao: document.getElementById("origem_ingestao").value || "manual",
      indicado_por: document.getElementById("indicado_por").value.trim(),
      nome,
      marca: document.getElementById("marca").value.trim(),
      categoria,
      dulcor: document.getElementById("dulcor").value,
      acucarGPorL: acucarVal !== "" ? parseFloat(acucarVal) : null,
      abv: abvVal !== "" ? parseFloat(abvVal) : null,
      volumeMl: volumeVal !== "" ? parseInt(volumeVal, 10) : null,
      preco: precoVal !== "" ? parseFloat(precoVal) : null,
      avaliacao: avaliacaoVal !== "" ? parseFloat(avaliacaoVal) : null,
      vezesComprado: vezesVal !== "" ? parseInt(vezesVal, 10) : 0,
      notasSensoriais: document.getElementById("notasSensoriais").value.trim(),
      favorito: document.getElementById("favorito").checked,
      nuncaSugerir: document.getElementById("nuncaSugerir").checked,
      foto: fotoBase64Atual || ""
    });

    try {
      await salvarBebida(bebidaObj);
      resetarFormulario();
      await recarregarCatalogo();
      ativarAba("tab-catalogo");
      mostrarToast(
        idExistente
          ? "Bebida atualizada!"
          : isWishlist
            ? "Adicionada em Quero Provar 📌!"
            : "Bebida salva no catálogo!"
      );
    } catch (err) {
      console.error("Erro ao salvar bebida:", err);
      mostrarToast("Erro ao salvar bebida.");
    }
  });
}

function exibirPreviaFoto(base64) {
  const label = document.getElementById("label-foto-preview");
  const container = document.getElementById("preview-foto-container");
  const img = document.getElementById("img-preview");

  if (base64 && img && container && label) {
    img.src = base64;
    container.classList.remove("hidden");
    label.classList.add("hidden");
  }
}

function limparFotoFormulario() {
  fotoBase64Atual = "";
  const inputFoto = document.getElementById("input-foto");
  const label = document.getElementById("label-foto-preview");
  const container = document.getElementById("preview-foto-container");
  const img = document.getElementById("img-preview");

  if (inputFoto) inputFoto.value = "";
  if (img) img.src = "";
  container?.classList.add("hidden");
  label?.classList.remove("hidden");
}

function resetarFormulario() {
  const form = document.getElementById("form-bebida");
  form?.reset();
  document.getElementById("bebida-id").value = "";
  document.getElementById("lcbo_sku").value = "";
  document.getElementById("origem_ingestao").value = "manual";
  document.getElementById("indicado_por").value = "";
  document.getElementById("titulo-form-bebida").textContent = "Nova Bebida";
  document.getElementById("btn-salvar-bebida").textContent = "Salvar Bebida";
  document.getElementById("btn-cancelar-edicao").classList.add("hidden");
  limparFotoFormulario();
  const txtAssistido = document.getElementById("texto-assistido-lcbo");
  if (txtAssistido) txtAssistido.value = "";
}

function preencherFormularioParaEdicao(bebida, focarNota = false) {
  resetarFormulario();
  document.getElementById("bebida-id").value = bebida.id;
  document.getElementById("lcbo_sku").value = bebida.lcbo_sku || "";
  document.getElementById("origem_ingestao").value = bebida.origem_ingestao || "manual";
  document.getElementById("indicado_por").value = bebida.indicado_por || "";

  document.getElementById("titulo-form-bebida").textContent = focarNota
    ? "Avaliar Bebida Provada"
    : "Editar Bebida";
  document.getElementById("btn-salvar-bebida").textContent = focarNota
    ? "✅ Concluir Avaliação"
    : "Atualizar Bebida";
  document.getElementById("btn-cancelar-edicao").classList.remove("hidden");

  document.getElementById("nome").value = bebida.nome || "";
  document.getElementById("marca").value = bebida.marca || "";
  document.getElementById("categoria").value = bebida.categoria || "";
  document.getElementById("dulcor").value = bebida.dulcor || "";
  document.getElementById("acucarGPorL").value = bebida.acucarGPorL ?? "";
  document.getElementById("abv").value = bebida.abv ?? "";
  document.getElementById("volumeMl").value = bebida.volumeMl ?? "";
  document.getElementById("preco").value = bebida.preco ?? "";
  document.getElementById("avaliacao").value = bebida.avaliacao ?? "";
  document.getElementById("vezesComprado").value = bebida.vezesComprado ?? "";
  document.getElementById("notasSensoriais").value = bebida.notasSensoriais || "";
  document.getElementById("is-wishlist").checked = !focarNota && bebida.status === "wishlist";
  document.getElementById("favorito").checked = Boolean(bebida.favorito);
  document.getElementById("nuncaSugerir").checked = Boolean(bebida.nuncaSugerir);

  if (bebida.foto) {
    fotoBase64Atual = bebida.foto;
    exibirPreviaFoto(bebida.foto);
  }

  ativarAba("tab-cadastro");

  if (focarNota) {
    const selNota = document.getElementById("avaliacao");
    selNota?.scrollIntoView({ behavior: "smooth", block: "center" });
    selNota?.focus();
  }
}

// ============================================================================
// 7. CATÁLOGO, WISHLIST ("QUERO PROVAR") E RENDERIZAÇÃO SEGURA (DOM / XSS SAFE)
// ============================================================================

function configurarCatalogo() {
  const inputBusca = document.getElementById("busca-catalogo");
  const chips = document.querySelectorAll(".chip-filter");

  inputBusca?.addEventListener("input", (e) => {
    termoBuscaAtual = e.target.value.trim().toLowerCase();
    renderizarCatalogo();
  });

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      chips.forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      filtroChipAtivo = chip.dataset.filtro || "todos";
      renderizarCatalogo();
    });
  });
}

async function recarregarCatalogo() {
  catalogoAtual = await listarBebidas();
  catalogoAtual.sort((a, b) => {
    const da = new Date(a.atualizadoEm || a.dataCadastro || 0).getTime();
    const db = new Date(b.atualizadoEm || b.dataCadastro || 0).getTime();
    return db - da;
  });
  atualizarVisibilidadeOnboarding();
  renderizarCatalogo();
  atualizarEstatisticasPerfil();
}

function renderizarCatalogo() {
  const container = document.getElementById("lista-bebidas");
  const resumo = document.getElementById("resumo-catalogo");
  if (!container) return;

  const perfilAtual = construirPerfilPaladar(catalogoAtual);

  let filtradas = catalogoAtual.filter((b) => {
    if (filtroChipAtivo === "wishlist" && b.status !== "wishlist") return false;
    if (filtroChipAtivo === "favoritos" && !b.favorito) return false;
    if (filtroChipAtivo === "bem-avaliados" && (b.avaliacao === null || b.avaliacao < 4)) return false;
    if (filtroChipAtivo === "nunca-sugerir" && !b.nuncaSugerir) return false;

    if (termoBuscaAtual) {
      const texto = [b.nome, b.marca, b.categoria, b.dulcor, b.notasSensoriais, b.indicado_por]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!texto.includes(termoBuscaAtual)) return false;
    }

    return true;
  });

  // Se estiver na aba/filtro Wishlist, ordena automaticamente pelo maior % de Match
  if (filtroChipAtivo === "wishlist") {
    filtradas = [...filtradas].sort((a, b) => {
      const matchA = calcularPalateMatch(a, catalogoAtual, perfilAtual).score;
      const matchB = calcularPalateMatch(b, catalogoAtual, perfilAtual).score;
      return matchB - matchA;
    });
  }

  if (resumo) {
    const totalWishlist = catalogoAtual.filter((b) => b.status === "wishlist").length;
    resumo.textContent =
      filtroChipAtivo === "wishlist"
        ? `Quero Provar: ${filtradas.length} bebida(s) ordenadas por afinidade`
        : `Exibindo ${filtradas.length} de ${catalogoAtual.length} registro(s) (${totalWishlist} na Wishlist)`;
  }

  container.innerHTML = "";

  if (filtradas.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent =
      catalogoAtual.length === 0
        ? "Seu catálogo está vazio. Toque em 'Cadastrar' para registrar sua primeira bebida!"
        : filtroChipAtivo === "wishlist"
          ? "Sua lista 'Quero Provar' está vazia. Cadastre uma bebida marcando 'Salvar em Quero Provar'."
          : "Nenhuma bebida encontrada com este filtro.";
    container.appendChild(empty);
    return;
  }

  filtradas.forEach((bebida) => {
    container.appendChild(criarCardBebida(bebida, perfilAtual));
  });
}

function criarCardBebida(bebida, perfilPreCalculado = null) {
  const isWishlist = bebida.status === "wishlist";
  const card = document.createElement("article");
  card.className =
    "drink-card" +
    (bebida.nuncaSugerir ? " blocked-card" : "") +
    (isWishlist ? " wishlist-card" : "");

  // Topo (Foto + Informações)
  const top = document.createElement("div");
  top.className = "drink-card-top";

  if (bebida.foto) {
    const img = document.createElement("img");
    img.className = "drink-thumb";
    img.src = bebida.foto;
    img.alt = bebida.nome || "Rótulo";
    top.appendChild(img);
  } else {
    const ph = document.createElement("div");
    ph.className = "drink-thumb-placeholder";
    ph.textContent = isWishlist ? "📌" : "🍷";
    top.appendChild(ph);
  }

  const info = document.createElement("div");
  info.className = "drink-info";

  const titleRow = document.createElement("div");
  titleRow.className = "drink-title-row";

  const title = document.createElement("h3");
  title.className = "drink-title";
  title.textContent = `${bebida.favorito ? "⭐ " : ""}${bebida.nome}`;
  titleRow.appendChild(title);
  info.appendChild(titleRow);

  if (bebida.marca || bebida.indicado_por) {
    const brand = document.createElement("div");
    brand.className = "drink-brand";
    const partes = [];
    if (bebida.marca) partes.push(bebida.marca);
    if (bebida.indicado_por) partes.push(`Indicação: ${bebida.indicado_por}`);
    brand.textContent = partes.join(" • ");
    info.appendChild(brand);
  }

  // Badges
  const badges = document.createElement("div");
  badges.className = "badges-wrap";

  if (isWishlist) {
    badges.appendChild(criarBadge("📌 Quero Provar", "badge-wishlist"));
  }
  if (bebida.categoria) {
    badges.appendChild(criarBadge(bebida.categoria));
  }

  const perfilAtual = perfilPreCalculado || construirPerfilPaladar(catalogoAtual);
  const match = calcularPalateMatch(bebida, catalogoAtual, perfilAtual);

  if (!bebida.nuncaSugerir) {
    badges.appendChild(
      criarBadge(`🎯 ${match.score}% Match`, `badge-match-${match.nivel}`)
    );

    // Badge ultra-compacto na capa (detalhes completos abrem no modal)
    if (match.alertasDivergencia && match.alertasDivergencia.length > 0) {
      const qtd = match.alertasDivergencia.length;
      badges.appendChild(
        criarBadge(`⚠️ ${qtd} ${qtd === 1 ? "alerta" : "alertas"}`, "badge-alert-warn")
      );
    }
  }

  if (bebida.avaliacao !== null && bebida.avaliacao !== undefined) {
    badges.appendChild(criarBadge(`⭐ ${bebida.avaliacao}`, "badge-star"));
  }
  if (bebida.dulcor) {
    badges.appendChild(criarBadge(bebida.dulcor));
  }
  if (bebida.abv !== null && bebida.abv !== undefined) {
    badges.appendChild(criarBadge(`${bebida.abv}% ABV`));
  }
  if (bebida.acucarGPorL !== null && bebida.acucarGPorL !== undefined) {
    badges.appendChild(criarBadge(`${bebida.acucarGPorL} g/L`));
  }
  if (bebida.preco !== null && bebida.preco !== undefined) {
    badges.appendChild(criarBadge(`$${Number(bebida.preco).toFixed(2)}`));
  }
  if (bebida.vezesComprado > 0) {
    badges.appendChild(criarBadge(`🛒 ${bebida.vezesComprado}x`));
  }
  if (bebida.nuncaSugerir) {
    badges.appendChild(criarBadge("🚫 Nunca Sugerir", "badge-danger"));
  }

  info.appendChild(badges);
  top.appendChild(info);
  card.appendChild(top);

  if (bebida.notasSensoriais) {
    const notes = document.createElement("p");
    notes.className = "drink-notes-preview";
    notes.textContent = bebida.notasSensoriais;
    card.appendChild(notes);
  }

  // Botões de ação rápida
  const actions = document.createElement("div");
  actions.className = "drink-card-actions";

  const btnDetalhes = document.createElement("button");
  btnDetalhes.type = "button";
  btnDetalhes.className = "card-action-btn";
  btnDetalhes.textContent = "📋 Detalhes";
  btnDetalhes.addEventListener("click", () => abrirModalDetalhes(bebida));

  const btnMeio = document.createElement("button");
  btnMeio.type = "button";
  if (isWishlist) {
    btnMeio.className = "card-action-btn btn-promote-wishlist";
    btnMeio.textContent = "✅ Já Provei";
    btnMeio.addEventListener("click", async () => {
      bebida.status = "experimentada";
      await salvarBebida(bebida);
      await recarregarCatalogo();
      mostrarToast("Movida para o catálogo! Dê sua nota abaixo.");
      preencherFormularioParaEdicao(bebida, true);
    });
  } else {
    btnMeio.className = "card-action-btn";
    btnMeio.textContent = "🛒 +1 Compra";
    btnMeio.addEventListener("click", async () => {
      bebida.vezesComprado = (bebida.vezesComprado || 0) + 1;
      await salvarBebida(bebida);
      await recarregarCatalogo();
      mostrarToast(`Compra registrada (${bebida.vezesComprado}x)!`);
    });
  }

  const btnEditar = document.createElement("button");
  btnEditar.type = "button";
  btnEditar.className = "card-action-btn";
  btnEditar.textContent = "✏️ Editar";
  btnEditar.addEventListener("click", () => preencherFormularioParaEdicao(bebida, false));

  actions.appendChild(btnDetalhes);
  actions.appendChild(btnMeio);
  actions.appendChild(btnEditar);
  card.appendChild(actions);

  return card;
}

function criarBadge(texto, classeExtra = "") {
  const span = document.createElement("span");
  span.className = `badge ${classeExtra}`.trim();
  span.textContent = texto;
  return span;
}

// ============================================================================
// 8. MODAL DE FICHA TÉCNICA, ALERTAS DETALHADOS & COMPARTILHAMENTO
// ============================================================================

function configurarModal() {
  const modal = document.getElementById("modal-detalhes");
  const btnFechar = document.getElementById("btn-fechar-modal");

  btnFechar?.addEventListener("click", () => modal?.classList.add("hidden"));
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.add("hidden");
  });
}

async function compartilharBebidaLink(bebida) {
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams();
  params.set("indicacao", "1");
  if (bebida.nome) params.set("nome", bebida.nome);
  if (bebida.marca) params.set("marca", bebida.marca);
  if (bebida.categoria) params.set("categoria", bebida.categoria);
  if (bebida.dulcor) params.set("dulcor", bebida.dulcor);
  if (bebida.acucarGPorL !== null && bebida.acucarGPorL !== undefined) {
    params.set("acucarGPorL", String(bebida.acucarGPorL));
  }
  if (bebida.abv !== null && bebida.abv !== undefined) {
    params.set("abv", String(bebida.abv));
  }
  if (bebida.volumeMl) params.set("volumeMl", String(bebida.volumeMl));
  if (bebida.preco !== null && bebida.preco !== undefined) {
    params.set("preco", String(bebida.preco));
  }
  if (bebida.lcbo_sku) params.set("lcbo_sku", bebida.lcbo_sku);
  if (bebida.notasSensoriais) {
    params.set("notasSensoriais", bebida.notasSensoriais.slice(0, 220));
  }
  if (usuarioLogado?.displayName) {
    params.set("indicado_por", usuarioLogado.displayName.split(" ")[0]);
  }

  const linkCompleto = `${baseUrl}?${params.toString()}`;
  const textoShare = `🍷 Olha essa bebida no Sommeli-eh: ${bebida.nome}${
    bebida.marca ? ` (${bebida.marca})` : ""
  }`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: `Sommeli-eh: ${bebida.nome}`,
        text: textoShare,
        url: linkCompleto
      });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }

  try {
    await navigator.clipboard.writeText(`${textoShare}\n${linkCompleto}`);
    mostrarToast("Link da bebida copiado para enviar no WhatsApp!");
  } catch (err) {
    mostrarToast("Não foi possível copiar o link automaticamente.");
  }
}

function abrirModalDetalhes(bebida) {
  const modal = document.getElementById("modal-detalhes");
  const body = document.getElementById("modal-body-detalhes");
  if (!modal || !body) return;

  body.innerHTML = "";

  if (bebida.foto) {
    const img = document.createElement("img");
    img.className = "modal-hero-img";
    img.src = bebida.foto;
    img.alt = bebida.nome;
    body.appendChild(img);
  }

  const h2 = document.createElement("h2");
  h2.textContent = `${bebida.favorito ? "⭐ " : ""}${bebida.nome}`;
  body.appendChild(h2);

  if (bebida.marca || bebida.indicado_por) {
    const pMarca = document.createElement("p");
    pMarca.className = "helper-text";
    const infoSub = [];
    if (bebida.marca) infoSub.push(`Marca / Produtor: ${bebida.marca}`);
    if (bebida.indicado_por) infoSub.push(`Indicado por: ${bebida.indicado_por}`);
    pMarca.textContent = infoSub.join(" • ");
    body.appendChild(pMarca);
  }

  // Metadados técnicos
  const metaGrid = document.createElement("div");
  metaGrid.className = "modal-meta-list";

  const campos = [
    ["Status", bebida.status === "wishlist" ? "📌 Quero Provar" : "✅ Experimentada"],
    ["Categoria", bebida.categoria || "—"],
    ["Dulçor", bebida.dulcor || "—"],
    ["Açúcar", bebida.acucarGPorL !== null ? `${bebida.acucarGPorL} g/L` : "—"],
    ["Teor (ABV)", bebida.abv !== null ? `${bebida.abv}%` : "—"],
    ["Volume", bebida.volumeMl ? `${bebida.volumeMl} ml` : "—"],
    ["Preço (CAD)", bebida.preco !== null ? `$${Number(bebida.preco).toFixed(2)}` : "—"],
    ["Avaliação", bebida.avaliacao !== null ? `⭐ ${bebida.avaliacao} / 5` : "Sem nota"],
    ["Compras", `${bebida.vezesComprado || 0} vez(es)`]
  ];

  if (bebida.lcbo_sku) {
    campos.push(["SKU LCBO", `#${bebida.lcbo_sku}`]);
  }

  campos.forEach(([rotulo, valor]) => {
    const div = document.createElement("div");
    div.className = "modal-meta-item";
    const strong = document.createElement("strong");
    strong.textContent = `${rotulo}: `;
    div.appendChild(strong);
    div.appendChild(document.createTextNode(valor));
    metaGrid.appendChild(div);
  });
  body.appendChild(metaGrid);

  // Diagnóstico AI Palate Match + Alertas Discretos por Campo
  const matchInfo = calcularPalateMatch(bebida, catalogoAtual);
  const matchBox = document.createElement("div");
  matchBox.className = "modal-section-box";
  const h4Match = document.createElement("h4");
  h4Match.textContent = `🎯 Compatibilidade com Seu Paladar: ${matchInfo.score}%`;
  matchBox.appendChild(h4Match);

  if (matchInfo.motivos.length > 0) {
    const ulMatch = document.createElement("p");
    ulMatch.className = "helper-text";
    ulMatch.textContent = matchInfo.motivos.join(" • ");
    matchBox.appendChild(ulMatch);
  }
  body.appendChild(matchBox);

  if (matchInfo.alertasDivergencia && matchInfo.alertasDivergencia.length > 0) {
    const alertBox = document.createElement("div");
    alertBox.className = "modal-alerts-box";

    const h4Alert = document.createElement("h4");
    h4Alert.textContent = "⚠️ Pontos de Atenção em Relação ao Seu Perfil";
    alertBox.appendChild(h4Alert);

    const ulAlert = document.createElement("ul");
    ulAlert.className = "modal-alerts-list";
    matchInfo.alertasDivergencia.forEach((alerta) => {
      const li = document.createElement("li");
      li.textContent = `• ${alerta}`;
      ulAlert.appendChild(li);
    });
    alertBox.appendChild(ulAlert);
    body.appendChild(alertBox);
  }

  if (bebida.notasSensoriais) {
    const notasBox = document.createElement("div");
    notasBox.className = "modal-section-box";
    const h4 = document.createElement("h4");
    h4.textContent = "Notas Sensoriais";
    const p = document.createElement("p");
    p.textContent = bebida.notasSensoriais;
    notasBox.appendChild(h4);
    notasBox.appendChild(p);
    body.appendChild(notasBox);
  }

  // Botão Compartilhar Bebida (WhatsApp / Link 1-Toque)
  const shareBox = document.createElement("div");
  shareBox.className = "modal-section-box";
  const btnShare = document.createElement("button");
  btnShare.type = "button";
  btnShare.className = "btn-secondary";
  btnShare.textContent = "📤 Compartilhar Bebida (WhatsApp / Link)";
  btnShare.addEventListener("click", () => compartilharBebidaLink(bebida));
  shareBox.appendChild(btnShare);
  body.appendChild(shareBox);

  // Variações da mesma marca
  if (bebida.marca) {
    const mesmaMarca = catalogoAtual.filter(
      (item) => item.id !== bebida.id && item.marca && item.marca.toLowerCase() === bebida.marca.toLowerCase()
    );
    if (mesmaMarca.length > 0) {
      const boxMarca = document.createElement("div");
      boxMarca.className = "modal-section-box";
      const h4 = document.createElement("h4");
      h4.textContent = `Outras da marca ${bebida.marca} (${mesmaMarca.length})`;
      boxMarca.appendChild(h4);

      mesmaMarca.forEach((rel) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "related-pill";
        btn.textContent = `${rel.nome} ${rel.avaliacao ? `(⭐ ${rel.avaliacao})` : ""}`;
        btn.addEventListener("click", () => abrirModalDetalhes(rel));
        boxMarca.appendChild(btn);
      });
      body.appendChild(boxMarca);
    }
  }

  // Produtos similares (mesma categoria e dulçor)
  const similares = catalogoAtual
    .filter(
      (item) =>
        item.id !== bebida.id &&
        !item.nuncaSugerir &&
        item.categoria === bebida.categoria &&
        (!bebida.dulcor || item.dulcor === bebida.dulcor)
    )
    .slice(0, 4);

  if (similares.length > 0) {
    const boxSim = document.createElement("div");
    boxSim.className = "modal-section-box";
    const h4 = document.createElement("h4");
    h4.textContent = "Similares no seu catálogo";
    boxSim.appendChild(h4);

    similares.forEach((sim) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "related-pill";
      btn.textContent = `${sim.nome} ${sim.marca ? `- ${sim.marca}` : ""} ${sim.avaliacao ? `(⭐ ${sim.avaliacao})` : ""}`;
      btn.addEventListener("click", () => abrirModalDetalhes(sim));
      boxSim.appendChild(btn);
    });
    body.appendChild(boxSim);
  }

  // Botões Editar / Excluir no Modal
  const modalActions = document.createElement("div");
  modalActions.className = "modal-section-box cloud-actions-row";

  const btnEditModal = document.createElement("button");
  btnEditModal.type = "button";
  btnEditModal.className = "btn-secondary";
  btnEditModal.textContent = "✏️ Editar";
  btnEditModal.addEventListener("click", () => {
    modal.classList.add("hidden");
    preencherFormularioParaEdicao(bebida, false);
  });

  const btnDelModal = document.createElement("button");
  btnDelModal.type = "button";
  btnDelModal.className = "btn-danger-outline";
  btnDelModal.textContent = "🗑️ Excluir";
  btnDelModal.addEventListener("click", async () => {
    if (confirm(`Excluir "${bebida.nome}" do catálogo?`)) {
      await excluirBebida(bebida.id);
      modal.classList.add("hidden");
      await recarregarCatalogo();
      mostrarToast("Bebida excluída.");
    }
  });

  modalActions.appendChild(btnEditModal);
  modalActions.appendChild(btnDelModal);
  body.appendChild(modalActions);

  modal.classList.remove("hidden");
}

// ============================================================================
// 9. MOTOR ANALÍTICO DE SUGESTÕES (MATCH PERFEITO vs PARCIAL + SURPREENDA-ME)
// ============================================================================

function configurarSugestoes() {
  document.getElementById("btn-buscar-sugestoes")?.addEventListener("click", () => {
    executarFiltroSugestoes(false);
  });

  document.getElementById("btn-surpreenda-me")?.addEventListener("click", () => {
    executarFiltroSugestoes(true);
  });

  document.getElementById("btn-limpar-filtros-sugestao")?.addEventListener("click", () => {
    document.getElementById("filtro-palavras").value = "";
    document.getElementById("filtro-categoria").value = "";
    document.getElementById("filtro-dulcor").value = "";
    document.getElementById("filtro-abv-min").value = "";
    document.getElementById("filtro-abv-max").value = "";
    document.getElementById("filtro-acucar-min").value = "";
    document.getElementById("filtro-acucar-max").value = "";
    document.getElementById("filtro-preco-max").value = "";
    document.getElementById("filtro-historico").value = "todos";
    document.getElementById("resultados-sugestoes-wrapper").innerHTML = "";
  });
}

function executarFiltroSugestoes(modoSurpresa = false) {
  const wrapper = document.getElementById("resultados-sugestoes-wrapper");
  if (!wrapper) return;

  const candidatas = catalogoAtual.filter((b) => !b.nuncaSugerir);

  if (candidatas.length === 0) {
    wrapper.innerHTML = "";
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Nenhuma bebida elegível disponível para sugestão.";
    wrapper.appendChild(empty);
    return;
  }

  const palavrasRaw = document.getElementById("filtro-palavras").value.trim().toLowerCase();
  const palavras = palavrasRaw
    ? palavrasRaw.split(",").map((p) => p.trim()).filter(Boolean)
    : [];

  const categoria = document.getElementById("filtro-categoria").value;
  const dulcor = document.getElementById("filtro-dulcor").value;
  const abvMin = parseFloat(document.getElementById("filtro-abv-min").value);
  const abvMax = parseFloat(document.getElementById("filtro-abv-max").value);
  const acucarMin = parseFloat(document.getElementById("filtro-acucar-min").value);
  const acucarMax = parseFloat(document.getElementById("filtro-acucar-max").value);
  const precoMax = parseFloat(document.getElementById("filtro-preco-max").value);
  const historico = document.getElementById("filtro-historico").value;

  const perfeitas = [];
  const parciais = [];

  candidatas.forEach((b) => {
    let conflitoHard = false;
    let dadoIncompleto = false;

    if (categoria && b.categoria !== categoria) conflitoHard = true;
    if (dulcor) {
      if (!b.dulcor) dadoIncompleto = true;
      else if (b.dulcor !== dulcor) conflitoHard = true;
    }

    if (!isNaN(abvMin)) {
      if (b.abv === null || b.abv === undefined) dadoIncompleto = true;
      else if (b.abv < abvMin) conflitoHard = true;
    }
    if (!isNaN(abvMax)) {
      if (b.abv === null || b.abv === undefined) dadoIncompleto = true;
      else if (b.abv > abvMax) conflitoHard = true;
    }

    if (!isNaN(acucarMin)) {
      if (b.acucarGPorL === null || b.acucarGPorL === undefined) dadoIncompleto = true;
      else if (b.acucarGPorL < acucarMin) conflitoHard = true;
    }
    if (!isNaN(acucarMax)) {
      if (b.acucarGPorL === null || b.acucarGPorL === undefined) dadoIncompleto = true;
      else if (b.acucarGPorL > acucarMax) conflitoHard = true;
    }

    if (!isNaN(precoMax)) {
      if (b.preco === null || b.preco === undefined) dadoIncompleto = true;
      else if (b.preco > precoMax) conflitoHard = true;
    }

    if (historico === "wishlist" && b.status !== "wishlist") conflitoHard = true;
    if (historico === "favoritos" && !b.favorito) conflitoHard = true;
    if (historico === "bem-avaliados" && (b.avaliacao === null || b.avaliacao < 4)) conflitoHard = true;
    if (historico === "recomprados" && (!b.vezesComprado || b.vezesComprado < 2)) conflitoHard = true;

    if (palavras.length > 0) {
      const texto = [b.nome, b.marca, b.categoria, b.dulcor, b.notasSensoriais]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const bateu = palavras.some((p) => texto.includes(p));
      if (!bateu) conflitoHard = true;
    }

    if (!conflitoHard) {
      if (dadoIncompleto) parciais.push(b);
      else perfeitas.push(b);
    }
  });

  const perfilAtual = construirPerfilPaladar(catalogoAtual);

  const ordenarPorAfinidade = (a, b) => {
    const scoreA = calcularPalateMatch(a, catalogoAtual, perfilAtual).score;
    const scoreB = calcularPalateMatch(b, catalogoAtual, perfilAtual).score;
    return scoreB - scoreA;
  };

  perfeitas.sort(ordenarPorAfinidade);
  parciais.sort(ordenarPorAfinidade);

  wrapper.innerHTML = "";

  if (modoSurpresa) {
    const pool = perfeitas.length > 0 ? perfeitas : parciais;
    if (pool.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Nenhuma bebida corresponde aos critérios para sortear.";
      wrapper.appendChild(empty);
      return;
    }
    const escolhida = pool[Math.floor(Math.random() * pool.length)];
    const h3 = document.createElement("h3");
    h3.className = "suggestions-group-title";
    h3.textContent = "🎲 Escolha Surpresa do Sommeli-eh";
    wrapper.appendChild(h3);
    wrapper.appendChild(criarCardBebida(escolhida, perfilAtual));
    return;
  }

  if (perfeitas.length === 0 && parciais.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Nenhuma bebida encontrada com esses filtros.";
    wrapper.appendChild(empty);
    return;
  }

  if (perfeitas.length > 0) {
    const h3Perf = document.createElement("h3");
    h3Perf.className = "suggestions-group-title";
    h3Perf.textContent = `✨ Match Perfeito (${perfeitas.length})`;
    wrapper.appendChild(h3Perf);
    perfeitas.forEach((b) => wrapper.appendChild(criarCardBebida(b, perfilAtual)));
  }

  if (parciais.length > 0) {
    const h3Parc = document.createElement("h3");
    h3Parc.className = "suggestions-group-title";
    h3Parc.textContent = `🔎 Sugestões Parciais — Dados incompletos (${parciais.length})`;
    wrapper.appendChild(h3Parc);
    parciais.forEach((b) => wrapper.appendChild(criarCardBebida(b, perfilAtual)));
  }
}

// ============================================================================
// 10. PERFIL, ESTATÍSTICAS, BOOKMARKLET & BACKUP JSON
// ============================================================================

function gerarCodigoBookmarklet() {
  const appUrl = `${window.location.origin}${window.location.pathname}`;
  const fn = `(function(){var t=document.body.innerText||"";var u=location.href;var h=document.querySelector("h1");var n=h?h.innerText.trim():document.title;var p=new URLSearchParams();p.set("bm","1");p.set("origem_ingestao","lcbo_link");p.set("nome",n);var m=u.match(/-(\\d{5,8})(?:[/?#]|$)/);if(m)p.set("lcbo_sku",m[1]);var pr=t.match(/\\$\\s*(\\d{1,4}\\.\\d{2})/);if(pr)p.set("preco",pr[1]);var abv=t.match(/(\\d{1,2}(?:\\.\\d{1,2})?)\\s*%\\s*(?:alc|abv|vol)/i);if(abv)p.set("abv",abv[1]);var sug=t.match(/(\\d{1,4}(?:\\.\\d{1,2})?)\\s*g\\/L/i);if(sug)p.set("acucarGPorL",sug[1]);var ml=t.match(/(\\d{2,4})\\s*mL\\b/i);if(ml)p.set("volumeMl",ml[1]);window.open("${appUrl}?"+p.toString(),"_blank");})();`;
  return `javascript:${fn}`;
}

function configurarPerfilBackup() {
  const btnExportar = document.getElementById("btn-exportar-backup");
  const inputImportar = document.getElementById("input-importar-backup");
  const btnBookmarklet = document.getElementById("btn-copiar-bookmarklet");

  btnBookmarklet?.addEventListener("click", async () => {
    const code = gerarCodigoBookmarklet();
    try {
      await navigator.clipboard.writeText(code);
      mostrarToast("Código do favorito copiado! Cole na URL de um novo favorito no navegador.");
    } catch (err) {
      prompt("Copie o código abaixo e salve como URL de um Favorito:", code);
    }
  });

  btnExportar?.addEventListener("click", async () => {
    try {
      const total = await exportarBackupJson();
      mostrarToast(`Backup exportado com ${total} bebida(s)!`);
    } catch (err) {
      console.error("Erro ao exportar backup:", err);
      mostrarToast("Erro ao exportar backup.");
    }
  });

  inputImportar?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const res = await importarBackupJsonMesclar(file);
      await recarregarCatalogo();
      mostrarToast(`Importação concluída: +${res.adicionados} novas, ${res.atualizados} atualizadas.`);
    } catch (err) {
      console.error("Erro ao importar JSON:", err);
      mostrarToast("Arquivo JSON inválido ou corrompido.");
    } finally {
      inputImportar.value = "";
    }
  });
}

function atualizarEstatisticasPerfil() {
  const grid = document.getElementById("perfil-estatisticas");
  const statusAprendizado = document.getElementById("status-aprendizado-paladar");
  if (!grid) return;

  const resumo = calcularResumoEstatistico(catalogoAtual);

  if (statusAprendizado) {
    statusAprendizado.textContent = resumo.modoAprendizadoAtivo
      ? `🧠 Aprendizado automático ativo (${resumo.totalQualificadas} bebidas qualificadas analisadas).`
      : `🌱 Modo inicial ativo (${resumo.totalQualificadas}/${LIMIAR_APRENDIZADO_AUTOMATICO} avaliações 4+⭐ para calibragem automática completa).`;
  }

  grid.innerHTML = "";

  const stats = [
    [String(resumo.total), "Experimentadas"],
    [String(resumo.wishlistTotal), "Quero Provar 📌"],
    [String(resumo.favoritos), "Favoritas ⭐"],
    [String(resumo.mediaNota), "Média de Notas"],
    [String(resumo.categoriaFavorita), "Categoria Favorita"],
    [String(resumo.dulcorFavorito), "Dulçor Preferido"]
  ];

  stats.forEach(([valor, rotulo]) => {
    const box = document.createElement("div");
    box.className = "stat-box";

    const spanVal = document.createElement("span");
    spanVal.className = "stat-value";
    spanVal.textContent = valor;

    const spanLab = document.createElement("span");
    spanLab.className = "stat-label";
    spanLab.textContent = rotulo;

    box.appendChild(spanVal);
    box.appendChild(spanLab);
    grid.appendChild(box);
  });
}

// ============================================================================
// 11. UTILITÁRIO DE NOTIFICAÇÃO (TOAST)
// ============================================================================

let toastTimer = null;

function mostrarToast(mensagem) {
  const toast = document.getElementById("toast-notificacao");
  if (!toast) return;

  toast.textContent = mensagem;
  toast.classList.remove("hidden");

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 3200);
}