// storage.js
// Camada Híbrida de Persistência: IndexedDB (Offline-First) + Cloud Firestore (Multi-Tenant Sync)
// Sommeli-eh — Fase 4B (Etapa 4.5)

import {
  dbCloud,
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  writeBatch,
  serverTimestamp
} from "./firebase-config.js";

const DB_NAME = "SommeliEhDB";
const DB_VERSION = 1;
const STORE_NAME = "bebidas";

let dbInstance = null;
let currentUser = null;
let onSyncStatusCallback = null;

/**
 * Inicializa ou retorna a conexão com o IndexedDB local
 */
function abrirBancoLocal() {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      resolve(dbInstance);
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("nome", "nome", { unique: false });
        store.createIndex("categoria", "categoria", { unique: false });
        store.createIndex("favorito", "favorito", { unique: false });
      }
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;
      resolve(dbInstance);
    };

    request.onerror = (event) => {
      console.error("Erro ao abrir IndexedDB:", event.target.error);
      reject(event.target.error);
    };
  });
}

/**
 * Define o usuário autenticado atual e dispara callback de status
 */
function setUsuarioCloud(user) {
  currentUser = user || null;
}

function setSyncStatusListener(callback) {
  onSyncStatusCallback = callback;
}

function notificarSync(estado, mensagem = "") {
  if (typeof onSyncStatusCallback === "function") {
    onSyncStatusCallback({ estado, mensagem });
  }
}

/**
 * Garante que toda bebida tenha status obrigatório ("experimentada" | "wishlist")
 * e estrutura consistente (Retrocompatibilidade Fase 4B)
 */
function normalizarRegistroBebida(bebida) {
  if (!bebida || typeof bebida !== "object") return bebida;
  const statusValido = bebida.status === "wishlist" ? "wishlist" : "experimentada";
  return {
    ...bebida,
    status: statusValido,
    lcbo_sku: bebida.lcbo_sku ? String(bebida.lcbo_sku).trim() : "",
    origem_ingestao: bebida.origem_ingestao || "manual",
    indicado_por: bebida.indicado_por ? String(bebida.indicado_por).trim() : ""
  };
}

/**
 * Sanitiza e normaliza o objeto da bebida antes de enviar ao Firestore (remove undefined e padroniza tipos)
 */
function prepararParaFirestore(bebida) {
  const normalizada = normalizarRegistroBebida(bebida);
  const limpo = {};
  Object.keys(normalizada).forEach((chave) => {
    if (normalizada[chave] !== undefined) {
      limpo[chave] = normalizada[chave];
    }
  });
  if (limpo.id !== undefined) {
    limpo.id = String(limpo.id);
  }
  if (!limpo.dataCadastro) {
    limpo.dataCadastro = new Date().toISOString();
  }
  if (!limpo.atualizadoEm) {
    limpo.atualizadoEm = limpo.dataCadastro;
  }
  limpo.updatedAtCloud = serverTimestamp();
  return limpo;
}

/**
 * Salva ou atualiza uma bebida no IndexedDB e, se logado, sincroniza com Firestore
 */
async function salvarBebida(bebida) {
  const db = await abrirBancoLocal();
  const registro = normalizarRegistroBebida(bebida);

  if (!registro.id) {
    registro.id = `beb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  }
  if (!registro.dataCadastro) {
    registro.dataCadastro = new Date().toISOString();
  }
  registro.atualizadoEm = new Date().toISOString();

  // 1. Gravação imediata no IndexedDB (Offline-First)
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(registro);
    req.onsuccess = () => resolve(registro);
    req.onerror = (e) => reject(e.target.error);
  });

  // 2. Sincronização assíncrona com Cloud Firestore se autenticado
  if (currentUser && navigator.onLine) {
    try {
      notificarSync("syncing", "Salvando na nuvem...");
      const docRef = doc(dbCloud, "users", currentUser.uid, "bebidas", String(registro.id));
      await setDoc(docRef, prepararParaFirestore(registro), { merge: true });
      notificarSync("synced", "Sincronizado na nuvem");
    } catch (err) {
      console.warn("Falha ao sincronizar item na nuvem (mantido offline):", err);
      notificarSync("offline", "Salvo localmente (pendente de rede)");
    }
  }

  return registro;
}

/**
 * Lista todas as bebidas armazenadas no IndexedDB local (já normalizadas com status obrigatório)
 */
async function listarBebidas() {
  const db = await abrirBancoLocal();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const lista = (req.result || []).map((item) => normalizarRegistroBebida(item));
      resolve(lista);
    };
    req.onerror = (e) => reject(e.target.error);
  });
}

/**
 * Busca uma bebida específica pelo ID
 */
async function buscarBebidaPorId(id) {
  const db = await abrirBancoLocal();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result ? normalizarRegistroBebida(req.result) : null);
    req.onerror = (e) => reject(e.target.error);
  });
}

/**
 * Exclui uma bebida do IndexedDB e do Cloud Firestore (se logado)
 */
async function excluirBebida(id) {
  const db = await abrirBancoLocal();

  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = (e) => reject(e.target.error);
  });

  if (currentUser && navigator.onLine) {
    try {
      notificarSync("syncing", "Removendo da nuvem...");
      const docRef = doc(dbCloud, "users", currentUser.uid, "bebidas", String(id));
      await deleteDoc(docRef);
      notificarSync("synced", "Sincronizado na nuvem");
    } catch (err) {
      console.warn("Falha ao excluir item na nuvem:", err);
      notificarSync("error", "Erro ao sincronizar exclusão");
    }
  }
}

/**
 * Migração e Sincronização Bidirecional (IndexedDB <-> Firestore) ao fazer login
 * - Envia registros locais que ainda não existem ou são mais recentes na nuvem
 * - Baixa registros da nuvem que ainda não existem ou são mais recentes localmente
 */
async function sincronizarComNuvem(user) {
  if (!user) return { enviados: 0, baixados: 0 };
  currentUser = user;

  if (!navigator.onLine) {
    notificarSync("offline", "Modo offline (dados locais ativos)");
    return { enviados: 0, baixados: 0 };
  }

  try {
    notificarSync("syncing", "Sincronizando catálogo...");

    const locais = await listarBebidas();
    const mapaLocal = new Map(locais.map((item) => [String(item.id), item]));

    const colRef = collection(dbCloud, "users", user.uid, "bebidas");
    const snapshot = await getDocs(colRef);
    const mapaNuvem = new Map();

    snapshot.forEach((docSnap) => {
      const dados = docSnap.data();
      delete dados.updatedAtCloud;
      mapaNuvem.set(String(docSnap.id), normalizarRegistroBebida({ ...dados, id: docSnap.id }));
    });

    const paraEnviar = [];
    const paraSalvarLocal = [];

    // 1. Verifica itens locais para subir (migração inicial ou edições locais mais recentes)
    for (const [id, itemLocal] of mapaLocal.entries()) {
      const itemNuvem = mapaNuvem.get(id);
      if (!itemNuvem) {
        paraEnviar.push(itemLocal);
      } else {
        const dataLocal = new Date(itemLocal.atualizadoEm || itemLocal.dataCadastro || 0).getTime();
        const dataNuvem = new Date(itemNuvem.atualizadoEm || itemNuvem.dataCadastro || 0).getTime();
        if (dataLocal > dataNuvem) {
          paraEnviar.push(itemLocal);
        }
      }
    }

    // 2. Verifica itens da nuvem para baixar (restauração em outro aparelho ou updates mais recentes)
    for (const [id, itemNuvem] of mapaNuvem.entries()) {
      const itemLocal = mapaLocal.get(id);
      if (!itemLocal) {
        paraSalvarLocal.push(itemNuvem);
      } else {
        const dataLocal = new Date(itemLocal.atualizadoEm || itemLocal.dataCadastro || 0).getTime();
        const dataNuvem = new Date(itemNuvem.atualizadoEm || itemNuvem.dataCadastro || 0).getTime();
        if (dataNuvem > dataLocal) {
          paraSalvarLocal.push(itemNuvem);
        }
      }
    }

    // Envia em lotes (Batch de até 400 docs por segurança do limite de 500 do Firestore)
    if (paraEnviar.length > 0) {
      const batch = writeBatch(dbCloud);
      paraEnviar.slice(0, 400).forEach((item) => {
        const refDoc = doc(dbCloud, "users", user.uid, "bebidas", String(item.id));
        batch.set(refDoc, prepararParaFirestore(item), { merge: true });
      });
      await batch.commit();
    }

    // Grava itens baixados no IndexedDB
    if (paraSalvarLocal.length > 0) {
      const db = await abrirBancoLocal();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        paraSalvarLocal.forEach((item) => store.put(item));
        tx.oncomplete = () => resolve();
        tx.onerror = (e) => reject(e.target.error);
      });
    }

    const totalMsg =
      paraEnviar.length > 0 || paraSalvarLocal.length > 0
        ? `Nuvem atualizada (+${paraEnviar.length} env / +${paraSalvarLocal.length} rec)`
        : "Catálogo 100% sincronizado";

    notificarSync("synced", totalMsg);
    return { enviados: paraEnviar.length, baixados: paraSalvarLocal.length };
  } catch (err) {
    console.error("Erro na sincronização com Firestore:", err);
    notificarSync("error", "Erro ao sincronizar com a nuvem");
    throw err;
  }
}

/**
 * Comprime imagem via HTML Canvas (máx 800px / qualidade 0.72 -> ~120 KB)
 */
function comprimirImagem(file, maxWidth = 800, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.onerror = (err) => reject(err);
      img.src = e.target.result;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Exporta todo o catálogo local em arquivo JSON para portabilidade manual
 */
async function exportarBackupJson() {
  const bebidas = await listarBebidas();
  const payload = {
    app: "Sommeli-eh",
    versao: "4.5",
    exportadoEm: new Date().toISOString(),
    totalRegistros: bebidas.length,
    bebidas
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const dataHoje = new Date().toISOString().split("T")[0];

  const a = document.createElement("a");
  a.href = url;
  a.download = `sommeli-eh-backup-${dataHoje}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return bebidas.length;
}

/**
 * Importa arquivo JSON em modo Mesclar (preserva dados mais recentes e envia para nuvem se logado)
 */
async function importarBackupJsonMesclar(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const conteudo = JSON.parse(e.target.result);
        const listaImportada = Array.isArray(conteudo) ? conteudo : conteudo.bebidas;

        if (!Array.isArray(listaImportada)) {
          throw new Error("Formato de backup JSON inválido.");
        }

        const existentes = await listarBebidas();
        const mapaExistentes = new Map(existentes.map((b) => [String(b.id), b]));

        let adicionados = 0;
        let atualizados = 0;

        for (const item of listaImportada) {
          if (!item || !item.nome) continue;
          const id = String(item.id || `beb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
          item.id = id;

          const atual = mapaExistentes.get(id);
          if (!atual) {
            await salvarBebida(item);
            adicionados++;
          } else {
            const dataAtual = new Date(atual.atualizadoEm || atual.dataCadastro || 0).getTime();
            const dataImport = new Date(item.atualizadoEm || item.dataCadastro || 0).getTime();
            if (dataImport > dataAtual) {
              await salvarBebida(item);
              atualizados++;
            }
          }
        }

        resolve({ adicionados, atualizados, totalLido: listaImportada.length });
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsText(file);
  });
}

const SommeliStorage = {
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
};

window.SommeliStorage = SommeliStorage;

export {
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
};

export default SommeliStorage;