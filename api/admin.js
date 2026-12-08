// Panel de administración. Requiere la sesión de /api/login.
// GET  → todo el inventario, movimientos y banners.
// POST { accion, ... } → guarda cambios y devuelve el estado actualizado.
import { leer, guardar, sesionValida, cuerpoJSON, guardarFoto } from '../lib/store.js';
import { vistaAdmin, guardarProducto, eliminarProducto, registrarMovimiento, anularMovimiento, guardarBanners } from '../lib/logica.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!sesionValida(req)) return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a entrar con la contraseña.' });
  try {
    const estado = await leer();
    if (req.method === 'GET') return res.status(200).json(vistaAdmin(estado));
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });

    const b = cuerpoJSON(req);
    let mensaje = 'Guardado.';
    switch (b.accion) {
      case 'producto': {
        const p = guardarProducto(estado, b.producto || {});
        if (b.foto) {
          const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.foto));
          if (!m) throw Object.assign(new Error('La foto no es válida. Prueba con otra imagen.'), { status: 400 });
          const buf = Buffer.from(m[1], 'base64');
          if (buf.length > 3e6) throw Object.assign(new Error('La foto es muy pesada.'), { status: 400 });
          const k = await guardarFoto(`${p.id}-${Date.now().toString(36)}`, buf);
          p.img = '/api/foto?k=' + encodeURIComponent(k);
        }
        mensaje = `"${p.nombre}" guardado.`;
        break;
      }
      case 'eliminar': eliminarProducto(estado, b.id); mensaje = 'Producto eliminado.'; break;
      case 'movimiento': {
        const movs = Array.isArray(b.movimientos) ? b.movimientos : [b.movimiento];
        if (!movs.length || movs.length > 50) throw Object.assign(new Error('Agrega al menos un producto.'), { status: 400 });
        for (const m of movs) registrarMovimiento(estado, m); // si uno falla, no se guarda ninguno
        mensaje = movs.length === 1 ? 'Movimiento registrado.' : `${movs.length} movimientos registrados.`;
        break;
      }
      case 'anular': anularMovimiento(estado, b.mid); mensaje = 'Movimiento anulado y existencias devueltas.'; break;
      case 'banners': guardarBanners(estado, b.banners || {}); mensaje = 'Banners actualizados.'; break;
      default: return res.status(400).json({ error: 'Acción desconocida.' });
    }
    await guardar(estado);
    res.status(200).json({ mensaje, estado: vistaAdmin(estado) });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Algo falló al guardar: ' + (e.message || 'error desconocido') });
  }
}
