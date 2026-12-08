// GET /api/catalogo → productos con existencias y banners para la web pública.
import { leer } from '../lib/store.js';
import { vistaPublica } from '../lib/logica.js';

export default async function handler(req, res) {
  try {
    const datos = vistaPublica(await leer());
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
    res.status(200).json(datos);
  } catch (e) {
    res.status(500).json({ error: 'No se pudo cargar el catálogo.' });
  }
}
