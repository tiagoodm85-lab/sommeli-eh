// pwa-install.js
// Banner Nativo de Instalação PWA (Android/Chromium via beforeinstallprompt + Guia iOS/Safari)
// Sommeli-eh — Fase 4B (Seção 8.5 do ADR)

const SESSION_DISMISS_KEY = "sommeli_pwa_banner_dismissed";

let deferredInstallPrompt = null;
let onNotifyCallback = null;

/**
 * Verifica se o aplicativo já está rodando instalado (modo standalone / tela cheia)
 */
function isAppInstalado() {
  const isStandaloneMedia =
    window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
  const isIosStandalone = window.navigator.standalone === true;
  return Boolean(isStandaloneMedia || isIosStandalone);
}

/**
 * Detecta se o dispositivo é iOS / iPadOS (onde Safari não dispara beforeinstallprompt)
 */
function isDispositivoIos() {
  const ua = window.navigator.userAgent || "";
  const isIosUa = /iPad|iPhone|iPod/.test(ua);
  const isIpadOs =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return isIosUa || isIpadOs;
}

/**
 * Atualiza a visibilidade dos banners e botões de instalação na UI
 */
function atualizarUiInstalacao() {
  const bannerTopo = document.getElementById("pwa-install-banner");
  const bannerTitulo = document.getElementById("pwa-banner-title");
  const bannerDesc = document.getElementById("pwa-banner-desc");
  const btnInstalarTopo = document.getElementById("btn-pwa-install-banner");
  const guiaIosBox = document.getElementById("pwa-ios-guide-box");

  const cardPerfilPwa = document.getElementById("perfil-pwa-card");
  const btnInstalarPerfil = document.getElementById("btn-pwa-install-perfil");
  const statusPerfilPwa = document.getElementById("pwa-perfil-status-text");

  // 1. Se já estiver instalado como app nativo/PWA, oculta banners de instalação
  if (isAppInstalado()) {
    bannerTopo?.classList.add("hidden");
    if (statusPerfilPwa) {
      statusPerfilPwa.textContent = "✅ Aplicativo instalado na tela inicial.";
    }
    btnInstalarPerfil?.classList.add("hidden");
    cardPerfilPwa?.classList.remove("hidden");
    return;
  }

  const dispensadoNaSessao = sessionStorage.getItem(SESSION_DISMISS_KEY) === "1";

  // 2. Fluxo Android / Chromium (evento beforeinstallprompt capturado)
  if (deferredInstallPrompt) {
    if (bannerTitulo) bannerTitulo.textContent = "📲 Instale o Sommeli-eh";
    if (bannerDesc) {
      bannerDesc.textContent =
        "Acesso rápido na tela inicial e funcionamento 100% offline.";
    }
    btnInstalarTopo?.classList.remove("hidden");
    guiaIosBox?.classList.add("hidden");

    if (!dispensadoNaSessao) {
      bannerTopo?.classList.remove("hidden");
    } else {
      bannerTopo?.classList.add("hidden");
    }

    if (cardPerfilPwa) cardPerfilPwa.classList.remove("hidden");
    if (btnInstalarPerfil) {
      btnInstalarPerfil.textContent = "📲 Instalar App Sommeli-eh";
      btnInstalarPerfil.classList.remove("hidden");
    }
    if (statusPerfilPwa) {
      statusPerfilPwa.textContent =
        "Instale o app na tela inicial para abrir em tela cheia e receber links da LCBO.";
    }
    return;
  }

  // 3. Fluxo iOS / Safari (guia visual contextual em 2 passos)
  if (isDispositivoIos()) {
    if (bannerTitulo) bannerTitulo.textContent = "📲 Adicione à Tela de Início";
    if (bannerDesc) {
      bannerDesc.textContent =
        "Instale no iPhone/iPad para acesso instantâneo e offline:";
    }
    btnInstalarTopo?.classList.add("hidden");
    guiaIosBox?.classList.remove("hidden");

    if (!dispensadoNaSessao) {
      bannerTopo?.classList.remove("hidden");
    } else {
      bannerTopo?.classList.add("hidden");
    }

    if (cardPerfilPwa) cardPerfilPwa.classList.remove("hidden");
    btnInstalarPerfil?.classList.add("hidden");
    if (statusPerfilPwa) {
      statusPerfilPwa.textContent =
        "No Safari: toque em Compartilhar (⬆️) e escolha 'Adicionar à Tela de Início'.";
    }
    return;
  }

  // 4. Desktop/Navegador sem evento pendente: mantém dica discreta apenas na aba Perfil
  bannerTopo?.classList.add("hidden");
  if (cardPerfilPwa) cardPerfilPwa.classList.remove("hidden");
  btnInstalarPerfil?.classList.add("hidden");
  if (statusPerfilPwa) {
    statusPerfilPwa.textContent =
      "Use o menu do navegador ('Instalar aplicativo' ou 'Adicionar à tela inicial') se desejar fixar como app.";
  }
}

/**
 * Dispara o prompt nativo de instalação (Android / Chromium)
 */
async function acionarPromptInstalacao() {
  if (!deferredInstallPrompt) {
    if (isDispositivoIos()) {
      sessionStorage.removeItem(SESSION_DISMISS_KEY);
      atualizarUiInstalacao();
    }
    return false;
  }

  try {
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;

    if (outcome === "accepted") {
      if (typeof onNotifyCallback === "function") {
        onNotifyCallback("Instalação iniciada! O Sommeli-eh aparecerá na tela inicial.");
      }
      atualizarUiInstalacao();
      return true;
    } else {
      atualizarUiInstalacao();
      return false;
    }
  } catch (err) {
    console.warn("Erro ao acionar prompt de instalação PWA:", err);
    return false;
  }
}

/**
 * Inicializa os listeners globais do ciclo de vida de instalação PWA
 */
function inicializarInstalacaoPWA(notifyFn = null) {
  onNotifyCallback = notifyFn;

  const btnInstalarTopo = document.getElementById("btn-pwa-install-banner");
  const btnFecharBanner = document.getElementById("btn-pwa-dismiss-banner");
  const btnInstalarPerfil = document.getElementById("btn-pwa-install-perfil");

  btnInstalarTopo?.addEventListener("click", () => {
    acionarPromptInstalacao();
  });

  btnInstalarPerfil?.addEventListener("click", () => {
    acionarPromptInstalacao();
  });

  btnFecharBanner?.addEventListener("click", () => {
    sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
    document.getElementById("pwa-install-banner")?.classList.add("hidden");
  });

  // Captura evento nativo no Android / Chrome / Edge / Samsung Internet
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    atualizarUiInstalacao();
  });

  // Detecta conclusão da instalação
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    sessionStorage.removeItem(SESSION_DISMISS_KEY);
    atualizarUiInstalacao();
    if (typeof onNotifyCallback === "function") {
      onNotifyCallback("Sommeli-eh instalado com sucesso!");
    }
  });

  atualizarUiInstalacao();
}

const PwaInstall = {
  isAppInstalado,
  isDispositivoIos,
  acionarPromptInstalacao,
  inicializarInstalacaoPWA
};

window.PwaInstall = PwaInstall;

export {
  isAppInstalado,
  isDispositivoIos,
  acionarPromptInstalacao,
  inicializarInstalacaoPWA
};

export default PwaInstall;