import { useEffect, useState } from 'react';
import type { ChromeOfferResult, CpredCharacterData } from '@vtt/shared';
import { chromeErrorText, chromeOffer } from '../../socket.js';

/** Oferta Medyka dla pacjenta: liczy ją serwer, a okno pyta po każdej zmianie. */
export function useChromeOffer({
  surgeonTokenId,
  characterId,
  sheet,
  clinicOpen,
  nonce,
}: {
  surgeonTokenId: string | null;
  characterId: string | null;
  sheet: CpredCharacterData | null;
  clinicOpen: boolean | undefined;
  nonce: number;
}) {
  const [offer, setOffer] = useState<ChromeOfferResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  /** Etap 79h2: po zabiegu z ciała oferta liczy się od nowa (ciało straciło wiersz). */
  const [refresh, setRefresh] = useState(0);

  // Zmiana Medyka albo pacjenta zrzuca starą ofertę, żeby nie wyzerować zakładki
  // `focus.tab` (np. dynamicznego „Oczyszczenia”) zanim przyjdzie świeża odpowiedź.
  useEffect(() => {
    setOffer(null);
  }, [surgeonTokenId, characterId]);

  useEffect(() => {
    if (!surgeonTokenId || !characterId) {
      setOffer(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void chromeOffer({ surgeonTokenId, characterId }).then((ack) => {
      if (!alive) return;
      setLoading(false);
      if (ack.ok && ack.data) {
        setOffer(ack.data);
        setRefusal(null);
      } else {
        setOffer(null);
        setRefusal(ack.ok ? null : chromeErrorText(ack.error));
      }
    });
    return () => {
      alive = false;
    };
  }, [surgeonTokenId, characterId, sheet, clinicOpen, refresh, nonce]);

  return { offer, loading, refusal, reload: () => setRefresh((value) => value + 1) };
}
