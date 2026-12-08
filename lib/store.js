// Guarda el inventario en Vercel Blob privado (un solo archivo JSON).
// En Vercel se autentica solo (BLOB_STORE_ID + OIDC). En el computador, sin Blob, usa un archivo local para probar.
import { put, get } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import semilla from './semilla.js';

const RUTA = 'essere-admin/estado.json';
const TOKEN = () => process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN;
const EN_VERCEL = () => !!process.env.VERCEL;
const ARCHIVO_LOCAL = path.join(process.cwd(), '.datos-local', 'estado.json');

const copia = o => JSON.parse(JSON.stringify(o));

export async function leer() {
  if (!TOKEN()) {
    if (EN_VERCEL()) return copia(semilla); // aún no se conectó el almacenamiento: muestra el catálogo inicial
    try { return JSON.parse(await fs.readFile(ARCHIVO_LOCAL, 'utf8')); } catch { return copia(semilla); }
  }
  let r;
  try {
    r = await get(RUTA, { access: 'private', useCache: false });
  } catch (e) {
    if (e?.name === 'BlobNotFoundError') return copia(semilla);
    throw e;
  }
  if (!r || r.statusCode !== 200 || !r.stream) return copia(semilla); // aún no se ha guardado nada
  return JSON.parse(await new Response(r.stream).text());
}

export async function guardar(estado) {
  estado.actualizado = new Date().toISOString();
  estado.version = (estado.version || 0) + 1;
  const cuerpo = JSON.stringify(estado);
  if (!TOKEN()) {
    if (EN_VERCEL()) throw Object.assign(new Error('Falta conectar el almacenamiento (Vercel Blob) al proyecto. Sin eso no se pueden guardar cambios.'), { status: 503 });
    await fs.mkdir(path.dirname(ARCHIVO_LOCAL), { recursive: true });
    await fs.writeFile(ARCHIVO_LOCAL, cuerpo);
    return estado;
  }
  await put(RUTA, cuerpo, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  return estado;
}

// ---- Contraseña del panel (variable de entorno ADMIN_PASSWORD en Vercel)
const CLAVE = () => process.env.ADMIN_PASSWORD || '';
const firma = s => crypto.createHmac('sha256', 'essere-admin|' + CLAVE()).update(s).digest('hex');
const sha = s => crypto.createHash('sha256').update(String(s)).digest();

export const claveConfigurada = () => !!CLAVE();

export function claveCorrecta(intento) {
  if (!CLAVE()) return false;
  return crypto.timingSafeEqual(sha(intento), sha(CLAVE()));
}

export function crearSesion() {
  const vence = String(Date.now() + 12 * 3600e3);
  return `${vence}.${firma(vence)}`;
}

export function sesionValida(req) {
  if (!CLAVE()) return false;
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const [vence, f] = t.split('.');
  if (!vence || !f || Number(vence) < Date.now()) return false;
  const ok = firma(vence);
  return f.length === ok.length && crypto.timingSafeEqual(Buffer.from(f), Buffer.from(ok));
}

export function cuerpoJSON(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

// ---- Fotos de productos nuevos (privadas en Blob; la web las pide por /api/foto)
const CARPETA_FOTOS = path.join(process.cwd(), '.datos-local', 'fotos');
export const claveFotoValida = k => /^fotos\/[a-z0-9-]+\.jpg$/.test(String(k || ''));

export async function guardarFoto(nombre, buffer) {
  const k = `fotos/${nombre}.jpg`;
  if (!TOKEN()) {
    if (EN_VERCEL()) throw Object.assign(new Error('Falta conectar el almacenamiento (Vercel Blob).'), { status: 503 });
    await fs.mkdir(CARPETA_FOTOS, { recursive: true });
    await fs.writeFile(path.join(CARPETA_FOTOS, path.basename(k)), buffer);
    return k;
  }
  await put(k, buffer, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'image/jpeg' });
  return k;
}

export async function leerFoto(k) {
  if (!claveFotoValida(k)) return null;
  if (!TOKEN()) {
    try { return await fs.readFile(path.join(CARPETA_FOTOS, path.basename(k))); } catch { return null; }
  }
  const r = await get(k, { access: 'private' }).catch(() => null);
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  return Buffer.from(await new Response(r.stream).arrayBuffer());
}
