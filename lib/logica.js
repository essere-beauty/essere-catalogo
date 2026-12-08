// Reglas del inventario de Essere: stock, kits, ventas/entradas/salidas y lo que se muestra en la web.

export const CATEGORIAS = ['capilar', 'kits', 'perfumes', 'cuerpo', 'rostro', 'maquillaje', 'accesorios'];
export const TIPOS = { venta: 'Venta', entrada: 'Entrada', salida: 'Salida' };

const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const entero = v => (v === null || v === undefined || v === '' ? null : Math.round(Number(v)));

export function porId(estado, id) {
  return estado.productos.find(p => p.id === id);
}

// Un kit con componentes tiene como stock el mínimo de sus componentes.
// null = producto sin control de inventario (siempre se ofrece).
export function stockDe(estado, p) {
  if (p.comp && p.comp.length) {
    const s = p.comp.map(id => porId(estado, id)).filter(c => c && typeof c.stock === 'number').map(c => c.stock);
    return s.length ? Math.max(0, Math.min(...s)) : null;
  }
  return typeof p.stock === 'number' ? p.stock : null;
}

export const disponible = (estado, p) => {
  const s = stockDe(estado, p);
  return s === null || s > 0;
};

function itemPublico(estado, p) {
  return {
    id: p.id, marca: p.marca, cat: p.cat, nombre: p.nombre, variante: p.variante || null,
    pub: p.pub ?? null, may: p.may ?? null, antes: p.antes ?? null, img: p.img || null, nota: p.nota || '',
  };
}

// Lo que ve la web pública: solo productos marcados para la web y con existencias.
export function vistaPublica(estado) {
  const productos = estado.productos.filter(p => p.web && disponible(estado, p)).map(p => itemPublico(estado, p));
  const ids = new Set(productos.map(p => p.id));
  const banners = [];
  for (const tipo of ['combo', 'producto']) {
    const b = estado.banners?.[tipo];
    if (!b || !b.activo || !ids.has(b.id)) continue;
    banners.push({ tipo, titulo: b.titulo || '', texto: b.texto || '', precioPromo: b.precioPromo ?? null, id: b.id });
  }
  return { actualizado: estado.actualizado, productos, banners };
}

// Vista del panel: todo, con el stock calculado.
export function vistaAdmin(estado) {
  return {
    ...estado,
    productos: estado.productos.map(p => ({ ...p, stockCalc: stockDe(estado, p), disponible: disponible(estado, p) })),
  };
}

function slug(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'producto';
}

export function guardarProducto(estado, datos) {
  const nombre = String(datos.nombre || '').trim();
  const marca = String(datos.marca || '').trim();
  if (!nombre) throw err('El producto necesita un nombre.');
  if (!marca) throw err('El producto necesita una marca.');
  const cat = CATEGORIAS.includes(datos.cat) ? datos.cat : 'capilar';
  const comp = Array.isArray(datos.comp) ? datos.comp.filter(id => id && porId(estado, id) && id !== datos.id) : [];
  const limpio = {
    marca, cat, nombre,
    variante: String(datos.variante || '').trim() || null,
    pub: entero(datos.pub), may: entero(datos.may), antes: entero(datos.antes),
    img: String(datos.img || '').trim() || null,
    url: String(datos.url || '').trim() || null,
    web: !!datos.web,
    comp: comp.length ? comp : null,
    nota: String(datos.nota || '').trim(),
  };
  for (const k of ['pub', 'may', 'antes']) if (limpio[k] !== null && (!Number.isFinite(limpio[k]) || limpio[k] < 0)) throw err('Revisa los precios: deben ser números positivos.');
  const stock = entero(datos.stock);
  if (stock !== null && (!Number.isFinite(stock) || stock < 0)) throw err('El stock debe ser un número igual o mayor a 0.');

  let p = datos.id ? porId(estado, datos.id) : null;
  if (datos.id && !p) throw err('Ese producto ya no existe.', 404);
  if (!p) {
    let id = slug(marca + ' ' + nombre + ' ' + (limpio.variante || '')), n = 2;
    const base = id;
    while (porId(estado, id)) id = `${base}-${n++}`;
    p = { id };
    estado.productos.push(p);
  }
  Object.assign(p, limpio, { stock: limpio.comp ? null : stock });
  return p;
}

export function eliminarProducto(estado, id) {
  const i = estado.productos.findIndex(p => p.id === id);
  if (i < 0) throw err('Ese producto ya no existe.', 404);
  estado.productos.splice(i, 1);
  for (const p of estado.productos) if (p.comp) { p.comp = p.comp.filter(c => c !== id); if (!p.comp.length) p.comp = null; }
}

export function registrarMovimiento(estado, m) {
  const tipo = m.tipo;
  if (!TIPOS[tipo]) throw err('Tipo de movimiento no válido.');
  const p = porId(estado, m.id);
  if (!p) throw err('Elige un producto de la lista.');
  const cant = entero(m.cantidad);
  if (!cant || cant < 1) throw err('La cantidad debe ser 1 o más.');
  const canal = m.canal === 'mayorista' ? 'mayorista' : 'publico';

  // Qué existencias cambian: el producto o, si es kit, cada componente.
  const afectados = p.comp && p.comp.length ? p.comp.map(id => porId(estado, id)).filter(Boolean) : [p];
  if (tipo === 'entrada' && p.comp && p.comp.length) throw err('Los kits se arman con sus componentes: registra la entrada en cada producto del kit.');

  const detalle = [];
  if (tipo === 'venta' || tipo === 'salida') {
    for (const a of afectados) {
      if (typeof a.stock !== 'number') continue; // sin control de inventario
      if (a.stock < cant) throw err(`No hay suficiente "${a.nombre}${a.variante ? ' · ' + a.variante : ''}": quedan ${a.stock}.`);
    }
    for (const a of afectados) if (typeof a.stock === 'number') { a.stock -= cant; detalle.push({ id: a.id, delta: -cant }); }
  } else {
    for (const a of afectados) {
      const desdeNulo = typeof a.stock !== 'number';
      a.stock = (desdeNulo ? 0 : a.stock) + cant;
      detalle.push({ id: a.id, delta: cant, desdeNulo });
    }
  }

  let precio = entero(m.precio);
  if (tipo === 'venta' && (precio === null || !Number.isFinite(precio))) precio = canal === 'mayorista' ? p.may ?? p.pub : p.pub;
  if (precio !== null && (!Number.isFinite(precio) || precio < 0)) throw err('El precio no es válido.');
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(m.fecha || '') ? m.fecha : new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);

  const mov = {
    mid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    creado: new Date().toISOString(), fecha, tipo, id: p.id,
    nombre: p.nombre + (p.variante ? ' · ' + p.variante : ''), marca: p.marca,
    cantidad: cant, canal: tipo === 'venta' ? canal : null,
    precio: tipo === 'venta' ? precio : precio ?? null,
    total: tipo === 'venta' ? precio * cant : null,
    nota: String(m.nota || '').trim().slice(0, 300),
    detalle, anulado: false,
  };
  estado.movimientos.unshift(mov);
  return mov;
}

export function anularMovimiento(estado, mid) {
  const mov = estado.movimientos.find(x => x.mid === mid);
  if (!mov) throw err('No encontramos ese movimiento.', 404);
  if (mov.anulado) throw err('Ese movimiento ya estaba anulado.');
  for (const d of mov.detalle || []) {
    const a = porId(estado, d.id);
    if (!a) continue;
    if (typeof a.stock !== 'number') a.stock = 0;
    a.stock -= d.delta;
    if (a.stock < 0) a.stock = 0;
    if (d.desdeNulo && a.stock === 0) a.stock = null;
  }
  mov.anulado = true;
  mov.anuladoEn = new Date().toISOString();
}

export function guardarBanners(estado, b) {
  const uno = (x = {}) => ({
    activo: !!x.activo,
    id: x.id && porId(estado, x.id) ? x.id : null,
    titulo: String(x.titulo || '').trim().slice(0, 60),
    texto: String(x.texto || '').trim().slice(0, 240),
    precioPromo: entero(x.precioPromo),
  });
  estado.banners = { combo: uno(b.combo), producto: uno(b.producto) };
}
