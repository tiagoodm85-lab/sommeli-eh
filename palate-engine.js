// palate-engine.js
// AI Palate Match Engine (0% a 100% Client-Side) — Sommeli-eh (Fase 4A - Etapa 4.3)

const STOPWORDS_PT = new Set([
  "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas",
  "um", "uma", "uns", "umas", "com", "sem", "por", "para", "que", "muito",
  "pouco", "bem", "mais", "menos", "como", "mas", "ou", "ao", "aos", "a", "o"
]);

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
 * Calcula peso positivo de uma bebida experimentada no histórico do usuário (0 a 5)
 * Itens na wishlist nunca influenciam o perfil base.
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
 * Constrói o Perfil de Paladar consolidado do usuário apenas com bebidas experimentadas
 */
function construirPerfilPaladar(catalogo = []) {
  const categoriasPeso = new Map();
  const dulcorPeso = new Map();
  const marcasAprovadas = new Set();
  const tokensFrequencia = new Map();

  let somaAcucar = 0;
  let pesoAcucarTotal = 0;
  let minAcucarPreferido = Infinity;

  let somaAbv = 0;
  let pesoAbvTotal = 0;

  let totalReferenciasPositivas = 0;

  catalogo.forEach((b) => {
    if (b.status === "wishlist") return;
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
      if (acucar < minAcucarPreferido) minAcucarPreferido = acucar;
    }

    const abv = numeroValido(b.abv);
    if (abv !== null) {
      somaAbv += abv * peso;
      pesoAbvTotal += peso;
    }

    const tokens = extrairTokens(b.notasSensoriais);
    tokens.forEach((tok) => {
      tokensFrequencia.set(tok, (tokensFrequencia.get(tok) || 0) + peso);
    });
  });

  const topCategorias = [...categoriasPeso.entries()].sort((a, b) => b[1] - a[1]);
  const topDulcores = [...dulcorPeso.entries()].sort((a, b) => b[1] - a[1]);
  const maxPesoCategoria = topCategorias.length > 0 ? topCategorias[0][1] : 0;
  const maxPesoDulcor = topDulcores.length > 0 ? topDulcores[0][1] : 0;

  return {
    totalReferenciasPositivas,
    categoriasPeso,
    maxPesoCategoria,
    categoriaFavorita: topCategorias[0]?.[0] || null,
    dulcorPeso,
    maxPesoDulcor,
    dulcorFavorito: topDulcores[0]?.[0] || null,
    acucarMedio: pesoAcucarTotal > 0 ? somaAcucar / pesoAcucarTotal : null,
    minAcucarPreferido: Number.isFinite(minAcucarPreferido) ? minAcucarPreferido : null,
    abvMedio: pesoAbvTotal > 0 ? somaAbv / pesoAbvTotal : null,
    marcasAprovadas,
    tokensFrequencia
  };
}

/**
 * Calcula o Match de Paladar (0 a 100%) e lista alertas discretos para campos que não deram match
 */
function calcularPalateMatch(bebida, catalogo = [], perfilPreCalculado = null) {
  if (!bebida || bebida.nuncaSugerir) {
    return {
      score: 0,
      nivel: "bloqueado",
      motivos: ["Marcada como Nunca Sugerir"],
      alertasDivergencia: ["Bloqueada na lista Nunca Sugerir"]
    };
  }

  const perfil = perfilPreCalculado || construirPerfilPaladar(catalogo);
  const motivos = [];
  const alertasDivergencia = [];

  // Cold start: quando ainda não há avaliações/favoritos suficientes no catálogo
  if (perfil.totalReferenciasPositivas === 0) {
    let base = 65;
    if (bebida.favorito) base = 95;
    else {
      const nota = numeroValido(bebida.avaliacao);
      if (nota !== null) base = Math.round((nota / 5) * 100);
    }
    return {
      score: Math.max(0, Math.min(100, base)),
      nivel: base >= 75 ? "alto" : base >= 50 ? "medio" : "baixo",
      motivos: ["Avalie ou favorite bebidas para calibrar seu paladar"],
      alertasDivergencia: []
    };
  }

  // 1. Categoria (até 30 pts)
  let ptsCategoria = 12;
  if (bebida.categoria && perfil.maxPesoCategoria > 0) {
    const pesoCat = perfil.categoriasPeso.get(bebida.categoria) || 0;
    if (pesoCat > 0) {
      const ratio = pesoCat / perfil.maxPesoCategoria;
      ptsCategoria = Math.round(14 + ratio * 16);
      if (ratio >= 0.75) motivos.push(`Categoria favorita (${bebida.categoria})`);
    } else {
      ptsCategoria = 8;
      alertasDivergencia.push(`Categoria (${bebida.categoria})`);
    }
  }

  // 2. Dulçor & Açúcar g/L (até 25 pts)
  let ptsDulcor = 12;
  const acucar = numeroValido(bebida.acucarGPorL);
  if (bebida.dulcor && perfil.maxPesoDulcor > 0) {
    const pesoDul = perfil.dulcorPeso.get(bebida.dulcor) || 0;
    if (pesoDul > 0) {
      ptsDulcor = Math.round(14 + (pesoDul / perfil.maxPesoDulcor) * 11);
      motivos.push(`Dulçor alinhado (${bebida.dulcor})`);
    } else {
      ptsDulcor = 6;
      alertasDivergencia.push(`Dulçor (${bebida.dulcor})`);
    }
  } else if (acucar !== null && perfil.acucarMedio !== null) {
    const diff = Math.abs(acucar - perfil.acucarMedio);
    if (diff <= 6) {
      ptsDulcor = 24;
      motivos.push(`Açúcar ideal (${acucar} g/L)`);
    } else if (diff <= 15) {
      ptsDulcor = 17;
    } else {
      ptsDulcor = 8;
      alertasDivergencia.push(`Açúcar (${acucar} g/L)`);
    }
  }

  // 3. Teor Alcoólico ABV (até 15 pts)
  let ptsAbv = 9;
  const abv = numeroValido(bebida.abv);
  if (abv !== null && perfil.abvMedio !== null) {
    const diffAbv = Math.abs(abv - perfil.abvMedio);
    if (diffAbv <= 2.0) {
      ptsAbv = 15;
      motivos.push(`Teor alcoólico próximo ao seu padrão (${abv}%)`);
    } else if (diffAbv <= 5.0) {
      ptsAbv = 11;
    } else {
      ptsAbv = 5;
      alertasDivergencia.push(`ABV (${abv}%)`);
    }
  }

  // 4. Notas Sensoriais & Marca (até 15 pts)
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

  // 5. Evidência direta do próprio registro (até 15 pts)
  let ptsDireto = 7;
  const notaItem = numeroValido(bebida.avaliacao);
  if (bebida.favorito) {
    ptsDireto = 15;
    motivos.unshift("Marcada como Favorita ⭐");
  } else if (notaItem !== null) {
    if (notaItem >= 4.5) ptsDireto = 15;
    else if (notaItem >= 4.0) ptsDireto = 13;
    else if (notaItem >= 3.0) ptsDireto = 8;
    else ptsDireto = 1;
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
    alertasDivergencia: alertasDivergencia.slice(0, 3)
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
    dulcorFavorito: perfil.dulcorFavorito || "—"
  };
}

/**
 * Calcula estatísticas consolidadas e livres de NaN para a aba Perfil
 */
function calcularResumoEstatistico(catalogo = []) {
  const total = catalogo.length;
  const favoritos = catalogo.filter((b) => Boolean(b.favorito)).length;
  const bloqueados = catalogo.filter((b) => Boolean(b.nuncaSugerir)).length;

  const notasValidas = catalogo
    .map((b) => numeroValido(b.avaliacao))
    .filter((n) => n !== null);

  const mediaNota =
    notasValidas.length > 0
      ? (notasValidas.reduce((acc, n) => acc + n, 0) / notasValidas.length).toFixed(1)
      : "—";

  const perfil = construirPerfilPaladar(catalogo);

  return {
    total,
    favoritos,
    bloqueados,
    mediaNota,
    categoriaFavorita: perfil.categoriaFavorita || "—",
    dulcorFavorito: perfil.dulcorFavorito || "—"
  };
}

const PalateEngine = {
  construirPerfilPaladar,
  calcularPalateMatch,
  calcularResumoEstatistico
};

window.PalateEngine = PalateEngine;

export {
  construirPerfilPaladar,
  calcularPalateMatch,
  calcularResumoEstatistico
};

export default PalateEngine;