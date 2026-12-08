// Guarda el inventario en Vercel Blob (un solo archivo JSON).
// En el computador, sin BLOB_READ_WRITE_TOKEN, usa un archivo local para poder probar.
import { put, head, BlobNotFoundError } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import semilla from './semilla.js';

const RUTA = 'essere-admin/estado.json';
const TOKEN = () => process.env.BLOB_READ_WRITE_TOKEN;
const EN_VERCEL = () => !!process.env.VERCEL;
const ARCHIVO_LOCAL = path.join(process.cwd(), '.datos-local', 'estado.json');

const copia = o => JSON.parse(JSON.stringify(o));

export async function leer() {
  if (!TOKEN()) {
    if (EN_VERCEL()) return copia(semilla); // aún no se conectó el almacenamiento: muestra el catálogo inicial
    try { return JSON.parse(await fs.readFile(ARCHIVO_LOCAL, 'utf8')); } catch { return copia(semilla); }
  }
  let meta;
  try {
    meta = await head(RUTA);
  } catch (e) {
    if (e instanceof BlobNotFoundError || e?.name === 'BlobNotFoundError') return copia(semilla);
    throw e;
  }
  const r = await fetch(`${meta.url}?v=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`No se pudo leer el inventario (${r.status}).`);
  return r.json();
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
  await put(RUTA, cuerpo, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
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
