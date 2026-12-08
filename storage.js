/* ==========================================================================
   STORAGE.JS — Camada de Armazenamento Local (IndexedDB - Plano Free)
   Preparado para futura migração automática para Firebase (Plano Pro)
   ========================================================================== */

const DB_NAME = 'SommeliEhDB';
const DB_VERSION = 1;
const STORE_BEBIDAS = 'bebidas';
const STORE_PERFIL = 'perfil';

const SommeliStorage = {
  db: null,

  // 1. Inicializa e abre o banco de dados local no navegador do celular
  async init() {
    if (this.db) return this.db;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      // Executado na primeira abertura ou quando a versão do banco sobe
      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // Tabela (ObjectStore) de Bebidas
        if (!db.objectStoreNames.contains(STORE_BEBIDAS)) {
          const store = db.createObjectStore(STORE_BEBIDAS, { keyPath: 'id' });
          store.createIndex('userId', 'userId', { unique: false });
          store.createIndex('categoria', 'categoria', { unique: false });
        }

        // Tabela de Perfil e Preferências do Usuário
        if (!db.objectStoreNames.contains(STORE_PERFIL)) {
          db.createObjectStore(STORE_PERFIL, { keyPath: 'userId' });
        }
      };

      request.onsuccess = (event) => {
        this.db = event.target.result;
        resolve(this.db);
      };

      request.onerror = (event) => {
        console.error('Erro ao abrir IndexedDB:', event.target.error);
        reject(event.target.error);
      };
    });
  },

  // 2. Salvar ou Atualizar uma Bebida (Insert / Update)
  async salvarBebida(bebida) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_BEBIDAS], 'readwrite');
      const store = tx.objectStore(STORE_BEBIDAS);

      // Garante ID único e carimbo de data/hora
      if (!bebida.id) {
        bebida.id = 'beb_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      }
      bebida.userId = bebida.userId || 'usuario_demo';
      bebida.atualizadoEm = new Date().toISOString();

      const request = store.put(bebida);
      request.onsuccess = () => resolve(bebida);
      request.onerror = () => reject(request.error);
    });
  },

  // 3. Listar todas as bebidas do usuário local
  async listarBebidas(userId = 'usuario_demo') {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_BEBIDAS], 'readonly');
      const store = tx.objectStore(STORE_BEBIDAS);
      const index = store.index('userId');
      const request = index.getAll(userId);

      request.onsuccess = () => {
        // Ordena da mais recente para a mais antiga
        const lista = request.result.sort((a, b) => 
          new Date(b.atualizadoEm) - new Date(a.atualizadoEm)
        );
        resolve(lista);
      };
      request.onerror = () => reject(request.error);
    });
  },

  // 4. Buscar uma bebida específica pelo ID (para edição)
  async obterBebidaPorId(id) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_BEBIDAS], 'readonly');
      const store = tx.objectStore(STORE_BEBIDAS);
      const request = store.get(id);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },

  // 5. Excluir uma bebida
  async excluirBebida(id) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_BEBIDAS], 'readwrite');
      const store = tx.objectStore(STORE_BEBIDAS);
      const request = store.delete(id);

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  },

  // 6. Salvar Preferências e Lista "Nunca Sugerir"
  async salvarPerfil(dadosPerfil) {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_PERFIL], 'readwrite');
      const store = tx.objectStore(STORE_PERFIL);

      const perfil = {
        userId: 'usuario_demo',
        plano: 'free',
        nuncaSugerir: dadosPerfil.nuncaSugerir || [],
        atualizadoEm: new Date().toISOString()
      };

      const request = store.put(perfil);
      request.onsuccess = () => resolve(perfil);
      request.onerror = () => reject(request.error);
    });
  },

  // 7. Carregar Preferências do Usuário
  async obterPerfil(userId = 'usuario_demo') {
    await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([STORE_PERFIL], 'readonly');
      const store = tx.objectStore(STORE_PERFIL);
      const request = store.get(userId);

      request.onsuccess = () => {
        resolve(request.result || { userId, plano: 'free', nuncaSugerir: [] });
      };
      request.onerror = () => reject(request.error);
    });
  }
};
