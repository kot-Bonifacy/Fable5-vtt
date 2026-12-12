import { notifyInfo } from './notices.js';

/**
 * Pies zagrał turę bez modelu (etap 83d): gracz dostaje zdanie w świecie gry,
 * MG — także powód (serwer wysyła go tylko do MG).
 */
export function announceReflex(name: string, detail: string | undefined): void {
  notifyInfo(detail ? `${name} działa odruchowo. ${detail}` : `${name} działa odruchowo.`);
}
