/**
 * Optyka do ciemności: co daje noktowizję, a co termowizję (etap 85, decyzje MG
 * z 13.12.2026).
 *
 * Podręcznik zna jeden celownik i jeden wszczep, które robią oba naraz. Przy tym
 * stole noktowizja jest tania i uliczna (teren i figury, ale blisko), termowizja
 * droga i wojskowa (ciepło daleko, bez terenu), a oba tryby daje tylko sprzęt
 * z górnej półki. Moduł robi z tego dwie rzeczy:
 *
 *  - `CPRED_OPTICS_COMPENDIUM_FILE` — wpisy z zasad domowych, dokładane przez
 *    serwer do plików z dysku jak Farmaceutyki i pies. Treść własna, więc żyje
 *    w repo. Ceny są w skali podręcznika — cennik domowy mnoży je przy
 *    wczytaniu razem z resztą;
 *  - `withCpredOptics` — poprawki wpisów podręcznika i DLC: celownik noktowizyjny
 *    traci podczerwień, Militech Starshot dostaje drugi celownik. W kodzie,
 *    a nie w `data/private`, bo tamte pliki nadpisuje importer.
 *
 * Skutki liczą `nightsight.ts` (tryby), `attachments.ts` (`sight` celownika)
 * i `chromestats.ts` (chrom i gogle).
 */

import type { CompendiumEntry, CompendiumRegistry } from './compendium.js';

export const CPRED_NIGHT_SCOPE_ID = 'attachment.night-sight';
export const CPRED_THERMAL_SCOPE_ID = 'attachment.thermal-sight';

/** Broń, która poza noktowizyjnym ma wbudowany też celownik termowizyjny. */
const DUAL_SCOPE_WEAPON_IDS: ReadonlySet<string> = new Set(['weapon.militech-starshot-l-atgm-n']);

const SOURCE = 'Zasada domowa MG z 13.12.2026 (etap 85)';

export const CPRED_OPTICS_COMPENDIUM_FILE = {
  source: SOURCE,
  entries: [
    {
      id: CPRED_THERMAL_SCOPE_ID,
      category: 'attachment',
      name: 'Celownik termowizyjny',
      cost: 1000,
      costCategory: 'veryExpensive',
      tier: 3,
      fit: {},
      ignoresObscurement: true,
      sight: 'thermal',
      description:
        'Pasuje do: wszystkich broni dystansowych poza egzotycznymi. Z bronią w rękach włączasz ' +
        'termowizję w rządku „Wzrok”: widzisz ciepło figur jako plamy tak daleko, jak sięga ' +
        'wzrok, ale nie teren ani tego, kto to jest. Strzał z tej broni nie ma wtedy kar za ' +
        'ciemność, dym i mgłę. Noktowizji nie daje.',
    },
    {
      id: 'cyberware.noktowizja',
      category: 'cyberware',
      name: 'Noktowizja',
      type: 'cyberoptics',
      install: 'gallery',
      cost: 100,
      costCategory: 'premium',
      humanityLossFixed: 2,
      humanityLoss: '1k6',
      humanityLossHalved: true,
      requires: 'dwojga cyberoczu',
      paired: true,
      icon: 'cw-night',
      description:
        'Modyfikacja cyberoka. Wzmacniacz światła: w rządku „Wzrok” włączasz noktowizję, ' +
        'widzisz w ciemności teren i figury na 20 metrów i nie masz kar za ciemność, dym ' +
        'i mgłę przy strzale. Ciepła nie widzi. Wymaga dwojga cyberoczu i sparowania, ' +
        'zajmuje po 1 gnieździe.',
    },
    {
      id: 'cyberware.termowizja',
      category: 'cyberware',
      name: 'Termowizja',
      type: 'cyberoptics',
      install: 'clinic',
      cost: 500,
      costCategory: 'expensive',
      humanityLossFixed: 3,
      humanityLoss: '1k6',
      requires: 'cyberoka',
      icon: 'cw-thermal',
      description:
        'Modyfikacja cyberoka. Przetwornik podczerwieni: w rządku „Wzrok” włączasz ' +
        'termowizję, widzisz ciepło figur jako plamy tak daleko, jak sięga wzrok, i nie masz ' +
        'kar za ciemność, dym i mgłę przy strzale. Terenu i zimnych rzeczy nie pokazuje. ' +
        'Wystarczy jedno cyberoko.',
    },
    {
      id: 'gear.gogle-noktowizyjne',
      category: 'gear',
      name: 'Gogle noktowizyjne',
      cost: 100,
      costCategory: 'premium',
      tier: 1,
      electronics: true,
      description:
        'Wzmacniacz światła na pasku. Założone (karta, „Załóż” przy goglach) dają noktowizję ' +
        'w rządku „Wzrok”: teren i figury w ciemności na 20 metrów i żadnych kar za ciemność, ' +
        'dym i mgłę przy strzale. Na oczach mieszczą się jedne gogle.',
    },
    {
      id: 'gear.gogle-termowizyjne',
      category: 'gear',
      name: 'Gogle termowizyjne',
      cost: 500,
      costCategory: 'expensive',
      tier: 3,
      electronics: true,
      description:
        'Kamera podczerwieni na pasku, zwykle z demobilu. Założone (karta, „Załóż” przy ' +
        'goglach) dają termowizję w rządku „Wzrok”: ciepło figur jako plamy tak daleko, jak ' +
        'sięga wzrok, bez terenu, i żadnych kar za ciemność, dym i mgłę przy strzale. Na ' +
        'oczach mieszczą się jedne gogle.',
    },
  ],
};

/** Opis z DLC mówi o celowniku „noktowizyjnym na podczerwień” — już nie. */
function scopeWording(text: string, dual: boolean): string {
  return text.replace(
    /celownik noktowizyjny na podczerwień/g,
    dual ? 'celownik noktowizyjny i termowizyjny' : 'celownik noktowizyjny',
  );
}

function withOptics(entry: CompendiumEntry): CompendiumEntry {
  if (entry.category === 'attachment' && entry.id === CPRED_NIGHT_SCOPE_ID) {
    return {
      ...entry,
      name: 'Celownik noktowizyjny',
      sight: 'night',
      description:
        'Pasuje do: wszystkich broni dystansowych poza egzotycznymi. Z bronią w rękach włączasz ' +
        'noktowizję w rządku „Wzrok”: widzisz w ciemności teren i figury na 20 metrów, a strzał ' +
        'z tej broni nie ma kar za ciemność, dym i mgłę. Ciepła nie widzi — od tego jest ' +
        'celownik termowizyjny.',
    };
  }
  if (entry.category !== 'weapon' || !entry.builtInAttachmentIds?.includes(CPRED_NIGHT_SCOPE_ID)) {
    return entry;
  }
  const dual = DUAL_SCOPE_WEAPON_IDS.has(entry.id);
  return {
    ...entry,
    ...(entry.description ? { description: scopeWording(entry.description, dual) } : {}),
    ...(entry.features
      ? {
          features: entry.features.flatMap((feature) =>
            feature === 'Celownik na podczerwień'
              ? ['Celownik noktowizyjny', ...(dual ? ['Celownik termowizyjny'] : [])]
              : [feature],
          ),
        }
      : {}),
    builtInAttachmentIds:
      dual && !entry.builtInAttachmentIds.includes(CPRED_THERMAL_SCOPE_ID)
        ? [...entry.builtInAttachmentIds, CPRED_THERMAL_SCOPE_ID]
        : entry.builtInAttachmentIds,
  };
}

/** Katalog z plików po podziale optyki — woła go wyłącznie wczytanie kompendium. */
export function withCpredOptics(registry: CompendiumRegistry): CompendiumRegistry {
  const entries = registry.entries.map(withOptics);
  return { ...registry, entries, entryById: new Map(entries.map((entry) => [entry.id, entry])) };
}
