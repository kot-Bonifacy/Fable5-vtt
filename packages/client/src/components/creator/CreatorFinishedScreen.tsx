import type { CpredCharacterData, CpredCreationDraft, CreationFinishResult } from '@vtt/shared';
import { creationDataOf, formatEddies, formatLifestyle } from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { CreatorLeftOutside, CreatorRoleChores } from './AfterCreation.js';

/** What the last screen needs once the draft is gone from the server. */
export interface CreatorFinished {
  result: CreationFinishResult;
  draft: CpredCreationDraft;
}

/**
 * The wizard's last screen (naprawa 3a). The sheet is already open beside it;
 * this says where the token went — with the retry when it did not — and what
 * the character still lacks compared to the book, before the window closes.
 *
 * The approval and the figure are read **live** (#8, 26.09): the screen stays
 * open while the GM presses „Przyjmij do gry", and a promise frozen at
 * „Utwórz postać" kept saying „czeka na zatwierdzenie" after it had come.
 */
export function CreatorFinishedScreen({
  finished,
  busy,
  onRetryToken,
  onOpenSheet,
  onGo,
  onClose,
}: {
  finished: CreatorFinished;
  busy: boolean;
  onRetryToken: () => void;
  onOpenSheet: () => void;
  /** After „Przejdź" to a panel of the card — the wizard steps aside. */
  onGo: () => void;
  onClose: () => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const data = creationDataOf(registry);
  const { result, draft } = finished;
  const sheet = result.data as CpredCharacterData;
  const playReady = useCharacterStore(
    (s) => s.characters[result.id]?.playReady ?? result.playReady,
  );
  // The player always stands on the active scene, so a figure placed there
  // reaches this store — the server sends it before the approved sheet.
  const standing = useTokenStore((s) =>
    Object.values(s.tokens).some((token) => token.characterId === result.id),
  );
  const tokenStatus = standing ? 'placed' : result.tokenStatus;
  // #9: a figure owed without an active scene walks on at the next activation.
  const retry = tokenStatus === 'failed';

  return (
    <div className="sheet-body creator-body">
      <div className="creator-step creator-finished">
        <p className="creator-notice creator-notice--done" role="status">
          Postać „{result.name}” utworzona — karta, eurodolce i zakupy są zapisane, a karta jest
          otwarta obok.
          {!playReady
            ? ' Teraz czeka na zatwierdzenie MG: do tego czasu karta jest tylko do podglądu.'
            : !result.playReady
              ? ' MG przyjął ją do gry — karta jest już w pełni twoja.'
              : null}
        </p>

        <dl className="creator-facts">
          <div>
            <dt>Żeton</dt>
            <dd>
              {tokenStatus === 'placed'
                ? 'Stoi na aktywnej scenie.'
                : tokenStatus === 'awaiting-gm'
                  ? playReady
                    ? 'Nie stoi: nie ma aktywnej sceny — stanie sam, gdy MG ją włączy.'
                    : 'Stanie na aktywnej scenie, gdy MG przyjmie postać do gry.'
                  : tokenStatus === 'not-requested'
                    ? 'Nie stawiano — tak wybrano w kroku „Opis”.'
                    : tokenStatus === 'no-scene'
                      ? 'Nie stoi: nie ma aktywnej sceny — stanie sam, gdy MG ją włączy.'
                      : 'Nie udało się potwierdzić postawienia.'}
            </dd>
          </div>
          <div>
            <dt>Na karcie</dt>
            <dd>{formatEddies(sheet.eddies)} ed</dd>
          </div>
          <div>
            <dt>Poziom życia</dt>
            <dd>{sheet.lifestyle ? formatLifestyle(sheet.lifestyle) : 'NPC — bez rachunków'}</dd>
          </div>
        </dl>
        {retry ? (
          <div className="creator-notice creator-notice--warn" role="alert">
            <p>
              Ponowienie nie utworzy drugiej karty. Po zamknięciu kreatora żeton postawi już tylko
              MG (⊕ przy postaci w zakładce „Postacie”).
            </p>
            <button type="button" className="small-button" disabled={busy} onClick={onRetryToken}>
              Ponów postawienie żetonu
            </button>
          </div>
        ) : null}

        <section className="creator-summary-section" aria-label="Co jeszcze dojdzie">
          <h4>Co jeszcze dojdzie</h4>
          <CreatorLeftOutside draft={draft} data={data} />
        </section>

        <CreatorRoleChores sheet={sheet} characterId={result.id} waiting={!playReady} onGo={onGo} />

        <div className="creator-finished-actions">
          <button type="button" className="small-button" onClick={onOpenSheet}>
            Pokaż kartę
          </button>
          <button type="button" className="small-button small-button--primary" onClick={onClose}>
            Zamknij kreator
          </button>
        </div>
      </div>
    </div>
  );
}
