// palate-engine.js
// AI Palate Match Engine v4.5.2 (0% a 100% Client-Side + Pattern Discovery + Micro-Onboarding)
// Sommeli-eh — Fase 4B (Etapa 4.5.2)

const STORAGE_KEY_ONBOARDING = "sommeli_onboarding_prefs";
const LIMIAR_APRENDIZADO_AUTOMATICO = 5;

const STOPWORDS_PT = new Set([
  "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas",
  "um", "uma", "uns", "umas", "com", "sem", "por", "para", "que", "muito",
  "pouco", "bem", "mais", "menos", "como", "mas", "ou", "ao", "aos", "a", "o"
]);

const MAPA_ACUCAR_POR_DULCOR = {
  "Extra Seco": 2,
  "Seco": 6,
  "Meio-Seco": 18,
  "Suave / Doce": 45,
  "Licoroso / Sobremesa": 90
};

/**
 * Normaliza texto para comparação léxica sem acentos
 */
function normalizarTexto(texto) {
  if (!texto) return "";
  return String(texto)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
}

/**
 * Extrai tokens relevantes das notas sensoriais
 */
function extrairTokens(texto) {
  const norm = normalizarTexto(texto);
  if (!norm) return [];
  return norm
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS_PT.has(t));
}

/**
 * Verifica se um valor numérico é válido (evita "", null, undefined, NaN)
 */
function numeroValido(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lê as preferências iniciais do Micro-Onboarding (3 parâmetros) salvas localmente
 */
function obterPreferenciasOnboarding() {
  try {
    const bruto = localStorage.getItem(STORAGE_KEY_ONBOARDING);
    if (!bruto) {
      return {
        configurado: false,
        dulcorPreferido: "",
        acucarMinRef: null,
        abvMaxRef: null,
        categoriasPreferidas: []
      };
    }
    const parsed = JSON.parse(bruto);
    const dulcorPref = typeof parsed.dulcorPreferido === "string" ? parsed.dulcorPreferido : "";
    const acucarExplicit = numeroValido(parsed.acucarMinRef);
    const acucarDerivado =
      acucarExplicit !== null
        ? acucarExplicit
        : dulcorPref && MAPA_ACUCAR_POR_DULCOR[dulcorPref] !== undefined
          ? MAPA_ACUCAR_POR_DULCOR[dulcorPref]
          : null;

    return {
      configurado: Boolean(parsed.configurado),
      dulcorPreferido: dulcorPref,
      acucarMinRef: acucarDerivado,
      abvMaxRef: numeroValido(parsed.abvMaxRef),
      categoriasPreferidas: Array.isArray(parsed.categoriasPreferidas)
        ? parsed.categoriasPreferidas.filter(Boolean)
        : []
    };
  } catch (err) {
    console.warn("Erro ao ler preferências de onboarding:", err);
    return {
      configurado: false,
      dulcorPreferido: "",
      acucarMinRef: null,
      abvMaxRef: null,
      categoriasPreferidas: []
    };
  }
}

/**
 * Salva as preferências iniciais do Micro-Onboarding (3 parâmetros)
 */
function salvarPreferenciasOnboarding(prefs = {}) {
  const dulcorPref = typeof prefs.dulcorPreferido === "string" ? prefs.dulcorPreferido.trim() : "";
  const acucarExplicit = numeroValido(prefs.acucarMinRef);
  const acucarDerivado =
    acucarExplicit !== null
      ? acucarExplicit
      : dulcorPref && MAPA_ACUCAR_POR_DULCOR[dulcorPref] !== undefined
        ? MAPA_ACUCAR_POR_DULCOR[dulcorPref]
        : null;

  const payload = {
    configurado: true,
    dulcorPreferido: dulcorPref,
    acucarMinRef: acucarDerivado,
    abvMaxRef: numeroValido(prefs.abvMaxRef),
    categoriasPreferidas: Array.isArray(prefs.categoriasPreferidas)
      ? prefs.categoriasPreferidas.filter(Boolean)
      : [],
    atualizadoEm: new Date().toISOString()
  };

  localStorage.setItem(STORAGE_KEY_ONBOARDING, JSON.stringify(payload));
  return payload;
}

/**
 * Calcula peso positivo de uma bebida experimentada no histórico do usuário.
 * Itens na wishlist ou marcados como Nunca Sugerir têm peso 0.
 */
function pesoPositivoBebida(b) {
  if (!b || b.nuncaSugerir || b.status === "wishlist") return 0;
  const nota = numeroValido(b.avaliacao);
  const fav = Boolean(b.favorito);
  const compras = numeroValido(b.vezesComprado) || 0;

  let peso = 0;
  if (fav) peso += 2.5;
  if (nota !== null) {
    if (nota >= 4.5) peso += 2.5;
    else if (nota >= 4.0) peso += 2.0;
    else if (nota >= 3.5) peso += 1.2;
    else if (nota < 3.0) return 0;
  }
  if (compras >= 2) peso += Math.min(1.5, compras * 0.4);

  return peso;
}

/**
 * Verifica se a bebida conta como referência qualificada (>= 4.0 estrelas ou favorita)
 */
function isReferenciaQualificada(b) {
  if (!b || b.nuncaSugerir || b.status === "wishlist") return false;
  const nota = numeroValido(b.avaliacao);
  return Boolean(b.favorito) || (nota !== null && nota >= 4.0);
}

/**
 * Constrói o Perfil de Paladar consolidado do usuário:
 * - Ativa descoberta estatística automática a partir de >= 5 bebidas qualificadas
 * - Usa o Micro-Onboarding (3 parâmetros) como base complementar/inicial em Cold Start
 */
function construirPerfilPaladar(catalogo = []) {
  const onboarding = obterPreferenciasOnboarding();

  const categoriasPeso = new Map();
  const dulcorPeso = new Map();
  const marcasAprovadas = new Set();
  const tokensFrequencia = new Map();

  let somaAcucar = 0;
  let pesoAcucarTotal = 0;
  const valoresAcucarQualificados = [];

  let somaAbv = 0;
  let pesoAbvTotal = 0;
  const valoresAbvQualificados = [];

  const valoresPrecoQualificados = [];

  let totalReferenciasPositivas = 0;
  let totalQualificadas = 0;

  catalogo.forEach((b) => {
    if (!b || b.status === "wishlist" || b.nuncaSugerir) return;

    const qualificada = isReferenciaQualificada(b);
    if (qualificada) totalQualificadas++;

    const peso = pesoPositivoBebida(b);
    if (peso <= 0) return;

    totalReferenciasPositivas++;

    if (b.categoria) {
      categoriasPeso.set(b.categoria, (categoriasPeso.get(b.categoria) || 0) + peso);
    }

    if (b.dulcor) {
      dulcorPeso.set(b.dulcor, (dulcorPeso.get(b.dulcor) || 0) + peso);
    }

    if (b.marca) {
      marcasAprovadas.add(normalizarTexto(b.marca));
    }

    const acucar = numeroValido(b.acucarGPorL);
    if (acucar !== null) {
      somaAcucar += acucar * peso;
      pesoAcucarTotal += peso;
      if (qualificada) valoresAcucarQualificados.push(acucar);
    }

    const abv = numeroValido(b.abv);
    if (abv !== null) {
      somaAbv += abv * peso;
      pesoAbvTotal += peso;
      if (qualificada) valoresAbvQualificados.push(abv);
    }

    const preco = numeroValido(b.preco);
    if (preco !== null && qualificada) {
      valoresPrecoQualificados.push(preco);
    }

    const tokens = extrairTokens(b.notasSensoriais);
    tokens.forEach((tok) => {
      tokensFrequencia.set(tok, (tokensFrequencia.get(tok) || 0) + peso);
    });
  });

  const modoAprendizadoAtivo = totalQualificadas >= LIMIAR_APRENDIZADO_AUTOMATICO;

  // Faixas de conforto descobertas automaticamente (usando percentis 20% e 80% para evitar outliers)
  const calcularFaixaConforto = (lista) => {
    if (!lista || lista.length === 0) return null;
    const ordenada = [...lista].sort((a, b) => a - b);
    const idxMin = Math.floor(ordenada.length * 0.2);
    const idxMax = Math.min(ordenada.length - 1, Math.ceil(ordenada.length * 0.8) - 1);
    return {
      min: ordenada[idxMin],
      max: ordenada[idxMax]
    };
  };

  const faixaAcucar = modoAprendizadoAtivo ? calcularFaixaConforto(valoresAcucarQualificados) : null;
  const faixaAbv = modoAprendizadoAtivo ? calcularFaixaConforto(valoresAbvQualificados) : null;
  const faixaPreco = modoAprendizadoAtivo ? calcularFaixaConforto(valoresPrecoQualificados) : null;

  // Integra preferências do Micro-Onboarding caso o aprendizado automático ainda não atingiu 5 itens
  if (!modoAprendizadoAtivo && onboarding.categoriasPreferidas.length > 0) {
    onboarding.categoriasPreferidas.forEach((cat) => {
      if (!categoriasPeso.has(cat)) {
        categoriasPeso.set(cat, 2.0);
      }
    });
  }

  if (!modoAprendizadoAtivo && onboarding.dulcorPreferido) {
    if (!dulcorPeso.has(onboarding.dulcorPreferido)) {
      dulcorPeso.set(onboarding.dulcorPreferido, 2.0);
    }
  }

  const topCategorias = [...categoriasPeso.entries()].sort((a, b) => b[1] - a[1]);
  const topDulcores = [...dulcorPeso.entries()].sort((a, b) => b[1] - a[1]);
  const maxPesoCategoria = topCategorias.length > 0 ? topCategorias[0][1] : 0;
  const maxPesoDulcor = topDulcores.length > 0 ? topDulcores[0][1] : 0;

  return {
    modoAprendizadoAtivo,
    totalQualificadas,
    faltamParaAprendizado: Math.max(0, LIMIAR_APRENDIZADO_AUTOMATICO - totalQualificadas),
    totalReferenciasPositivas,
    onboarding,
    categoriasPeso,
    maxPesoCategoria,
    categoriaFavorita: topCategorias[0]?.[0] || null,
    dulcorPeso,
    maxPesoDulcor,
    dulcorFavorito: topDulcores[0]?.[0] || null,
    acucarMedio: pesoAcucarTotal > 0 ? somaAcucar / pesoAcucarTotal : null,
    faixaAcucar,
    abvMedio: pesoAbvTotal > 0 ? somaAbv / pesoAbvTotal : null,
    faixaAbv,
    faixaPreco,
    marcasAprovadas,
    tokensFrequencia
  };
}

/**
 * Calcula o Match de Paladar (0 a 100%) e gera alertas discretos detalhados por campo divergente
 */
function calcularPalateMatch(bebida, catalogo = [], perfilPreCalculado = null) {
  if (!bebida || bebida.nuncaSugerir) {
    return {
      score: 0,
      nivel: "bloqueado",
      motivos: ["Marcada como Nunca Sugerir"],
      alertasDivergencia: ["Bloqueada na sua lista Nunca Sugerir"]
    };
  }

  const perfil = perfilPreCalculado || construirPerfilPaladar(catalogo);
  const motivos = [];
  const alertasDivergencia = [];

  const notaItem = numeroValido(bebida.avaliacao);
  if (notaItem !== null && notaItem < 2.0 && !bebida.favorito) {
    return {
      score: 12,
      nivel: "baixo",
      motivos: [`Avaliada anteriormente com ⭐ ${notaItem}`],
      alertasDivergencia: [`Nota anterior baixa (⭐ ${notaItem})`]
    };
  }

  // Cold start total: sem histórico qualificado E sem micro-onboarding configurado
  if (perfil.totalReferenciasPositivas === 0 && !perfil.onboarding.configurado) {
    let base = 65;
    if (bebida.favorito) base = 95;
    else if (notaItem !== null) base = Math.round((notaItem / 5) * 100);

    return {
      score: Math.max(0, Math.min(100, base)),
      nivel: base >= 75 ? "alto" : base >= 50 ? "medio" : "baixo",
      motivos: ["Configure seu perfil rápido ou avalie 5 bebidas para calibrar"],
      alertasDivergencia: []
    };
  }

  // 1. Categoria (até 28 pts)
  let ptsCategoria = 12;
  if (bebida.categoria && perfil.maxPesoCategoria > 0) {
    const pesoCat = perfil.categoriasPeso.get(bebida.categoria) || 0;
    if (pesoCat > 0) {
      const ratio = pesoCat / perfil.maxPesoCategoria;
      ptsCategoria = Math.round(14 + ratio * 14);
      if (ratio >= 0.7) motivos.push(`Categoria alinhada (${bebida.categoria})`);
    } else {
      ptsCategoria = 7;
      alertasDivergencia.push(`Categoria: ${bebida.categoria} (fora das suas favoritas)`);
    }
  }

  // 2. Dulçor & Açúcar Residual g/L (até 27 pts)
  let ptsDulcor = 12;
  const acucar = numeroValido(bebida.acucarGPorL);

  if (acucar !== null) {
    if (perfil.modoAprendizadoAtivo && perfil.faixaAcucar) {
      if (acucar >= perfil.faixaAcucar.min) {
        ptsDulcor = 27;
        motivos.push(`Açúcar na sua faixa (${acucar} g/L)`);
      } else {
        const diff = perfil.faixaAcucar.min - acucar;
        ptsDulcor = diff <= 4 ? 16 : 6;
        alertasDivergencia.push(
          `Açúcar: ${acucar} g/L (abaixo da sua faixa usual ≥ ${perfil.faixaAcucar.min} g/L)`
        );
      }
    } else if (perfil.onboarding.acucarMinRef !== null) {
      if (acucar >= perfil.onboarding.acucarMinRef) {
        ptsDulcor = 26;
        motivos.push(`Açúcar atende sua referência (${acucar} g/L)`);
      } else {
        ptsDulcor = 7;
        alertasDivergencia.push(
          `Açúcar: ${acucar} g/L (vs. sua referência de ≥ ${perfil.onboarding.acucarMinRef} g/L)`
        );
      }
    } else if (perfil.acucarMedio !== null) {
      const diff = Math.abs(acucar - perfil.acucarMedio);
      if (diff <= 6) {
        ptsDulcor = 25;
        motivos.push(`Açúcar ideal (${acucar} g/L)`);
      } else if (diff <= 15) {
        ptsDulcor = 17;
      } else {
        ptsDulcor = 8;
        alertasDivergencia.push(`Açúcar: ${acucar} g/L (média usual: ${perfil.acucarMedio.toFixed(0)} g/L)`);
      }
    }
  } else if (bebida.dulcor && perfil.maxPesoDulcor > 0) {
    const pesoDul = perfil.dulcorPeso.get(bebida.dulcor) || 0;
    if (pesoDul > 0) {
      ptsDulcor = Math.round(15 + (pesoDul / perfil.maxPesoDulcor) * 12);
      motivos.push(`Dulçor alinhado (${bebida.dulcor})`);
    } else {
      ptsDulcor = 6;
      const refDulcor = perfil.dulcorFavorito || perfil.onboarding.dulcorPreferido;
      alertasDivergencia.push(
        refDulcor ? `Dulçor: ${bebida.dulcor} (preferido: ${refDulcor})` : `Dulçor: ${bebida.dulcor}`
      );
    }
  }

  // 3. Teor Alcoólico ABV (até 15 pts)
  let ptsAbv = 9;
  const abv = numeroValido(bebida.abv);
  if (abv !== null) {
    if (perfil.modoAprendizadoAtivo && perfil.faixaAbv) {
      if (abv >= perfil.faixaAbv.min - 1.5 && abv <= perfil.faixaAbv.max + 1.5) {
        ptsAbv = 15;
        motivos.push(`Teor alcoólico no seu padrão (${abv}%)`);
      } else {
        ptsAbv = 6;
        alertasDivergencia.push(
          `ABV: ${abv}% (faixa habitual: ${perfil.faixaAbv.min}%–${perfil.faixaAbv.max}%)`
        );
      }
    } else if (perfil.onboarding.abvMaxRef !== null) {
      if (abv <= perfil.onboarding.abvMaxRef) {
        ptsAbv = 15;
        motivos.push(`ABV dentro do limite (${abv}%)`);
      } else {
        ptsAbv = 5;
        alertasDivergencia.push(`ABV: ${abv}% (acima do seu limite de ${perfil.onboarding.abvMaxRef}%)`);
      }
    } else if (perfil.abvMedio !== null) {
      const diffAbv = Math.abs(abv - perfil.abvMedio);
      if (diffAbv <= 2.0) {
        ptsAbv = 15;
        motivos.push(`Teor alcoólico próximo ao seu padrão (${abv}%)`);
      } else if (diffAbv <= 5.0) {
        ptsAbv = 11;
      } else {
        ptsAbv = 5;
        alertasDivergencia.push(`ABV: ${abv}% (média usual: ${perfil.abvMedio.toFixed(1)}%)`);
      }
    }
  }

  // 4. Faixa de Preço CAD (alerta informativo quando aprendizado ativo detecta desvio relevante)
  const preco = numeroValido(bebida.preco);
  if (preco !== null && perfil.modoAprendizadoAtivo && perfil.faixaPreco) {
    if (preco > perfil.faixaPreco.max * 1.25) {
      alertasDivergencia.push(
        `Preço: $${preco.toFixed(2)} (acima da sua faixa usual até $${perfil.faixaPreco.max.toFixed(2)})`
      );
    }
  }

  // 5. Notas Sensoriais & Marca (até 15 pts)
  let ptsSensorial = 6;
  if (bebida.marca && perfil.marcasAprovadas.has(normalizarTexto(bebida.marca))) {
    ptsSensorial += 5;
    motivos.push(`Marca já aprovada (${bebida.marca})`);
  }
  const tokensBebida = extrairTokens(bebida.notasSensoriais);
  if (tokensBebida.length > 0 && perfil.tokensFrequencia.size > 0) {
    let hits = 0;
    tokensBebida.forEach((t) => {
      if (perfil.tokensFrequencia.has(t)) hits++;
    });
    if (hits > 0) {
      ptsSensorial += Math.min(4, hits * 2);
      motivos.push("Notas sensoriais compatíveis");
    }
  }
  ptsSensorial = Math.min(15, ptsSensorial);

  // 6. Evidência direta do próprio registro (até 15 pts)
  let ptsDireto = 7;
  if (bebida.favorito) {
    ptsDireto = 15;
    motivos.unshift("Marcada como Favorita ⭐");
  } else if (notaItem !== null) {
    if (notaItem >= 4.5) ptsDireto = 15;
    else if (notaItem >= 4.0) ptsDireto = 13;
    else if (notaItem >= 3.0) ptsDireto = 8;
    else ptsDireto = 2;
  } else if ((numeroValido(bebida.vezesComprado) || 0) >= 2) {
    ptsDireto = 12;
  }

  let scoreTotal = ptsCategoria + ptsDulcor + ptsAbv + ptsSensorial + ptsDireto;

  if (notaItem !== null && notaItem < 3.0 && !bebida.favorito) {
    scoreTotal = Math.min(scoreTotal, 38);
  }

  const scoreFinal = Math.max(0, Math.min(100, Math.round(scoreTotal)));
  const nivel = scoreFinal >= 78 ? "alto" : scoreFinal >= 55 ? "medio" : "baixo";

  return {
    score: scoreFinal,
    nivel,
    motivos: motivos.slice(0, 3),
    alertasDivergencia
  };
}

/**
 * Calcula estatísticas consolidadas (considerando apenas bebidas experimentadas nas métricas de paladar)
 */
function calcularResumoEstatistico(catalogo = []) {
  const experimentadas = catalogo.filter((b) => b.status !== "wishlist");
  const wishlistTotal = catalogo.filter((b) => b.status === "wishlist").length;

  const total = experimentadas.length;
  const favoritos = experimentadas.filter((b) => Boolean(b.favorito)).length;
  const bloqueados = experimentadas.filter((b) => Boolean(b.nuncaSugerir)).length;

  const notasValidas = experimentadas
    .map((b) => numeroValido(b.avaliacao))
    .filter((n) => n !== null);

  const mediaNota =
    notasValidas.length > 0
      ? (notasValidas.reduce((acc, n) => acc + n, 0) / notasValidas.length).toFixed(1)
      : "—";

  const perfil = construirPerfilPaladar(experimentadas);

  return {
    total,
    wishlistTotal,
    favoritos,
    bloqueados,
    mediaNota,
    categoriaFavorita: perfil.categoriaFavorita || "—",
    dulcorFavorito: perfil.dulcorFavorito || "—",
    modoAprendizadoAtivo: perfil.modoAprendizadoAtivo,
    totalQualificadas: perfil.totalQualificadas,
    faltamParaAprendizado: perfil.faltamParaAprendizado
  };
}

const PalateEngine = {
  LIMIAR_APRENDIZADO_AUTOMATICO,
  obterPreferenciasOnboarding,
  salvarPreferenciasOnboarding,
  construirPerfilPaladar,
  calcularPalateMatch,
  calcularResumoEstatistico
};

window.PalateEngine = PalateEngine;

export {
  LIMIAR_APRENDIZADO_AUTOMATICO,
  obterPreferenciasOnboarding,
  salvarPreferenciasOnboarding,
  construirPerfilPaladar,
  calcularPalateMatch,
  calcularResumoEstatistico
};

export default PalateEngine;