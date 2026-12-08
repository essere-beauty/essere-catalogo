// POST /api/login { clave } → { token } válido por 12 horas.
import { claveConfigurada, claveCorrecta, crearSesion, cuerpoJSON } from '../lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  if (!claveConfigurada()) return res.status(503).json({ error: 'Falta configurar la contraseña (ADMIN_PASSWORD) en Vercel.' });
  const { clave } = cuerpoJSON(req);
  if (!claveCorrecta(clave || '')) {
    await new Promise(r => setTimeout(r, 900));
    return res.status(401).json({ error: 'Contraseña incorrecta.' });
  }
  res.status(200).json({ token: crearSesion() });
}
