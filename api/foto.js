// GET /api/foto?k=fotos/xxx.jpg → foto de un producto subida desde el panel.
import { leerFoto } from '../lib/store.js';

export default async function handler(req, res) {
  const k = new URL(req.url, 'http://x').searchParams.get('k');
  const buf = await leerFoto(k).catch(() => null);
  if (!buf) return res.status(404).json({ error: 'Foto no encontrada.' });
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).end(buf);
}
