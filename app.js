// app.js — Lógica Principal do Sommeli-eh (Fase 4A - Etapa 4.1: Auth & Cloud Sync)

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
  salvarBebida,
  listarBebidas,
  buscarBebidaPorId,
  excluirBebida,
  sincronizarComNuvem,
  comprimirImagem,
  exportarBackupJson,
  importarBackupJsonMesclar
} from "./storage.js";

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
  configurarNavegacao();
  configurarMonitorSync();
  configurarAutenticacao();
  configurarFormulario();
  configurarCatalogo();
  configurarSugestoes();
  configurarPerfilBackup();
  configurarModal();

  await recarregarCatalogo();
});

// ============================================================================
// 2. AUTENTICAÇÃO GOOGLE & SINCRONIZAÇÃO EM NUVEM (ETAPA 4.1)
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

  // Captura retorno caso o login mobile tenha usado redirect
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

  // Observador principal do estado de autenticação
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
// 3. NAVEGAÇÃO ENTRE ABAS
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
// 4. FORMULÁRIO DE CADASTRO E EDIÇÃO (CAMPOS VAZIOS POR PADRÃO)
// ============================================================================

function configurarFormulario() {
  const form = document.getElementById("form-bebida");
  const inputFoto = document.getElementById("input-foto");
  const btnRemoverFoto = document.getElementById("btn-remover-foto");
  const btnLimpar = document.getElementById("btn-limpar-form");
  const btnCancelarEdicao = document.getElementById("btn-cancelar-edicao");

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

    let registroAnterior = null;
    if (idExistente) {
      registroAnterior = await buscarBebidaPorId(idExistente);
    }

    const bebidaObj = {
      id: idExistente || undefined,
      dataCadastro: registroAnterior?.dataCadastro || new Date().toISOString(),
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
    };

    try {
      await salvarBebida(bebidaObj);
      resetarFormulario();
      await recarregarCatalogo();
      ativarAba("tab-catalogo");
      mostrarToast(idExistente ? "Bebida atualizada!" : "Bebida salva no catálogo!");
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
  document.getElementById("titulo-form-bebida").textContent = "Nova Bebida";
  document.getElementById("btn-salvar-bebida").textContent = "Salvar Bebida";
  document.getElementById("btn-cancelar-edicao").classList.add("hidden");
  limparFotoFormulario();
}

function preencherFormularioParaEdicao(bebida) {
  resetarFormulario();
  document.getElementById("bebida-id").value = bebida.id;
  document.getElementById("titulo-form-bebida").textContent = "Editar Bebida";
  document.getElementById("btn-salvar-bebida").textContent = "Atualizar Bebida";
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
  document.getElementById("favorito").checked = Boolean(bebida.favorito);
  document.getElementById("nuncaSugerir").checked = Boolean(bebida.nuncaSugerir);

  if (bebida.foto) {
    fotoBase64Atual = bebida.foto;
    exibirPreviaFoto(bebida.foto);
  }

  ativarAba("tab-cadastro");
}

// ============================================================================
// 5. CATÁLOGO, BUSCA E RENDERIZAÇÃO SEGURA (DOM / XSS SAFE)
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
  renderizarCatalogo();
  atualizarEstatisticasPerfil();
}

function renderizarCatalogo() {
  const container = document.getElementById("lista-bebidas");
  const resumo = document.getElementById("resumo-catalogo");
  if (!container) return;

  const filtradas = catalogoAtual.filter((b) => {
    if (filtroChipAtivo === "favoritos" && !b.favorito) return false;
    if (filtroChipAtivo === "bem-avaliados" && (b.avaliacao === null || b.avaliacao < 4)) return false;
    if (filtroChipAtivo === "nunca-sugerir" && !b.nuncaSugerir) return false;

    if (termoBuscaAtual) {
      const texto = [b.nome, b.marca, b.categoria, b.dulcor, b.notasSensoriais]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!texto.includes(termoBuscaAtual)) return false;
    }

    return true;
  });

  if (resumo) {
    resumo.textContent = `Exibindo ${filtradas.length} de ${catalogoAtual.length} bebida(s) no catálogo`;
  }

  container.innerHTML = "";

  if (filtradas.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent =
      catalogoAtual.length === 0
        ? "Seu catálogo está vazio. Toque em 'Cadastrar' para registrar sua primeira bebida!"
        : "Nenhuma bebida encontrada com este filtro.";