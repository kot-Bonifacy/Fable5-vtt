import { useState } from 'react';
import {
  type CpredArmorRow,
  type CpredCharacterData,
  cpredChromeShieldSwapCandidates,
  CPRED_CHROME_SHIELD_BROKEN_MESSAGE,
} from '@vtt/shared';
import { wearArmor, swapChromeShield } from '../../socket.js';
import { ItemIcon, useRowIcon } from '../ItemIcons.js';

/**
 * Nazwa pancerza z chromu (etap 79g1) — stała, bez uchwytu „na mapę” i bez
 * „Zdejmij”: Pancerz podskórny i Splot skórny siedzą pod skórą.
 */
export function ChromePlatingName({ row }: { row: CpredArmorRow }) {
  const rowIcon = useRowIcon();
  return (
    <span className="item-name-cell">
      <ItemIcon icon={rowIcon('armor', { ...row, armorLocation: row.location })} />
      <span
        className="weapon-innate-name"
        title="Pancerz z chromu pod skórą — chroni głowę i korpus. Nie zdejmuje się go ani nie oddaje; wychodzi z ciała tylko z wszczepem, u Medyka. Lokacja liczy najwyższą OB, a trafienie zdziera każde jej źródło naraz. Po dniu naturalnego leczenia odzyskuje 1 OB."
      >
        {row.name}
      </span>
    </span>
  );
}

/** Nazwa tarczy z ręki (etap 79e2) — stała, bez uchwytu „na mapę”: siedzi w cyberręce. */
export function ChromeShieldName({ row }: { row: CpredArmorRow }) {
  return (
    <span className="item-name-cell">
      <ItemIcon icon="shield" />
      <span
        className="weapon-innate-name"
        title="Tarcza kuloodporna w cyberręce (Wysuwana tarcza). Złożona jest ukryta i nie zajmuje ręki; nie sprzedaje się jej ani nie oddaje — wychodzi z ciała tylko z wszczepem, u Medyka."
      >
        {row.name}
      </span>
    </span>
  );
}

/**
 * „Rozłóż / Złóż” i „Wymień tarczę” przy tarczy z ręki (etap 79e2, G4):
 * rozłożenie i złożenie to gest tarczy (`armor:wear`, w walce Akcja), ale
 * tylko póki tarcza ma PW; wymiana na Tarczę kuloodporną z Wyposażenia —
 * poza walką (decyzja MG z 05.12).
 */
export function ChromeShieldActions({
  characterId,
  row,
  data,
}: {
  characterId: string;
  row: CpredArmorRow;
  data: CpredCharacterData;
}) {
  const [picking, setPicking] = useState(false);
  const deployed = row.equipped !== false;
  const broken = row.spCurrent < 1;
  const spares = cpredChromeShieldSwapCandidates(data.armor);
  return (
    <div className="armor-wear">
      <button
        type="button"
        className="small-button"
        disabled={broken}
        title={
          broken
            ? CPRED_CHROME_SHIELD_BROKEN_MESSAGE
            : deployed
              ? 'Tarcza chowa się w cyberręce — ręka wolna, tarcza ukryta. W walce kosztuje Akcję.'
              : 'Tarcza rozkłada się z cyberręki — zasłania jak Tarcza kuloodporna, ale zajmuje tę rękę. W walce kosztuje Akcję.'
        }
        onClick={() => void wearArmor(characterId, row.id, deployed ? 'remove' : 'wear')}
      >
        {deployed ? 'Złóż' : 'Rozłóż'}
      </button>
      {spares.length > 0 && (
        <button
          type="button"
          className="small-button"
          title="Wymień tarczę w ręce na Tarczę kuloodporną z Wyposażenia — zużyta wraca do Wyposażenia. Tylko poza walką."
          onClick={() =>
            spares.length === 1
              ? void swapChromeShield(characterId, row.id, spares[0]!.id)
              : setPicking((open) => !open)
          }
        >
          Wymień tarczę
        </button>
      )}
      {picking && spares.length > 1 && (
        <ul className="weapon-slot-picker">
          {spares.map((spare) => (
            <li key={spare.id}>
              <button
                type="button"
                className="weapon-picker-row"
                onClick={() => {
                  setPicking(false);
                  void swapChromeShield(characterId, row.id, spare.id);
                }}
              >
                <span className="weapon-picker-name">{spare.name}</span>
                <span className="weapon-picker-stats">
                  OB {spare.spCurrent}/{spare.sp}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
