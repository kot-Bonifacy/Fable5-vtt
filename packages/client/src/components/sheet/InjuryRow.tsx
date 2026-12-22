import {
  type CpredCareMode,
  type CpredCriticalInjuryRow,
  describeCpredTimer,
  cpredCareOptions,
  cpredTreatmentOptions,
  describeCareOptions,
  type TokenView,
} from '@vtt/shared';
import { TreatInjury } from '../TreatInjury.js';

/**
 * Rana załatana zostaje na karcie (etap 15) — milkną tylko jej skutki, i tylko
 * do końca dnia. Chip mówi kto i czym, a ⌫ obok kończy łatę: dzień mija na
 * stole, nie w zegarze VTT.
 */
function PatchedChip({ injury, onLift }: { injury: CpredCriticalInjuryRow; onLift: () => void }) {
  return injury.patched ? (
    <span
      className="injury-patched"
      title={`Załatane: ${injury.patched.skill} — ${injury.patched.by}. Efekt rany milczy do końca dnia.`}
    >
      załatana
      <button
        type="button"
        className="cp-mini-button"
        title="Minął dzień — łata puszcza, efekt rany wraca"
        aria-label={`Zdejmij łatę z rany: ${injury.name}`}
        onClick={onLift}
      >
        ⌫
      </button>
    </span>
  ) : null;
}

/** Skąd rana i co robi z rzutami — liczby, które silnik bierze z jej wiersza. */
function InjuryChips({ injury }: { injury: CpredCriticalInjuryRow }) {
  return (
    <>
      {/* Skąd ta rana (naprawa 31.08). Wyrzucona pokazuje wynik,
          nazwana — chip „nadana": ręka MG, gaz, granat hukowy albo
          Celowanie w nogę. Zero na miejscu wyniku znaczyło do 31.08
          dokładnie tyle, co brak wiersza, więc prowieniencja ginęła. */}
      {injury.rolled ? (
        <span className="injury-roll" title="Wynik 2k6 z tabeli ran krytycznych">
          2k6 = {injury.rolled}
        </span>
      ) : injury.assigned ? (
        <span className="injury-roll" title="Ranę nazwał efekt albo MG — nikt nie rzucał na tabelę">
          nadana
        </span>
      ) : null}
      {/*
          A wound that heals by itself (stage 16h). Worth a badge of its own
          rather than a line in the effect text: „czy to zejdzie samo" is the
          first thing a player asks about a blinded eye, and the answer
          differs depending on whether a fight is running.
      */}
      {injury.timed ? (
        <span className="injury-roll" title={injury.timed.source}>
          {describeCpredTimer(injury.timed)}
        </span>
      ) : null}
      {injury.deathSavePenalty ? (
        <span className="injury-penalty">+{injury.deathSavePenalty} do Testu Przeżywalności</span>
      ) : null}
      {/*
          Kara, której VTT nie umie zastosować samo: nie wie, w której
          ręce jest broń ani czy ten Test wymaga mówienia (s. 187–188).
          Stoi tu jako osobny chip, a nie w prozie efektu, bo to jedyny
          sposób, żeby ktokolwiek ją zauważył przed rzutem — samo okno
          rzutu podaje ją potem do kliknięcia.
      */}
      {injury.conditionalPenalty ? (
        <span
          className="injury-penalty"
          title={`Stosuje MG/gracz: ${injury.conditionalPenalty.condition}`}
        >
          {injury.conditionalPenalty.value} · {injury.conditionalPenalty.condition}
        </span>
      ) : null}
      {injury.headDamageMultiplier ? (
        <span
          className="injury-penalty"
          title="Obrażenia, które przejdą przez pancerz na głowie, mnożą się tym razem"
        >
          trafienia w głowę ×{injury.headDamageMultiplier}
        </span>
      ) : null}
    </>
  );
}

/**
 * „Załataj” i „Lecz” — dwa zdania z tabeli s. 187, dwa różne PT. Guzik stoi
 * tylko wtedy, gdy zdanie przy ranie da się odczytać na rzut („Nd." nie da się).
 * Załatanej rany nie łata się drugi raz: nie ma czego uciszać. Kasowanie ✕ obok
 * zostaje, bo MG musi móc zdjąć ranę rozstrzygniętą narracyjnie, bez rzutu.
 */
function CareButtons({
  injury,
  mode,
  setMode,
}: {
  injury: CpredCriticalInjuryRow;
  mode: CpredCareMode | null;
  setMode: (mode: CpredCareMode | null) => void;
}) {
  return (
    <>
      {cpredCareOptions(injury, 'quickFix').length > 0 && (
        <button
          type="button"
          className="cp-mini-button"
          disabled={injury.patched !== undefined}
          title={
            injury.patched
              ? 'Ta rana jest już załatana — jej efekt milczy do końca dnia.'
              : `Łatanie: ${describeCareOptions(cpredCareOptions(injury, 'quickFix'))}`
          }
          aria-label={`Załataj ranę: ${injury.name}`}
          onClick={() => setMode(mode === 'quickFix' ? null : 'quickFix')}
        >
          Załataj
        </button>
      )}
      {cpredTreatmentOptions(injury).length > 0 && (
        <button
          type="button"
          className="cp-mini-button"
          title={`Leczenie: ${describeCareOptions(cpredTreatmentOptions(injury))}`}
          aria-label={`Lecz ranę: ${injury.name}`}
          onClick={() => setMode(mode === 'treatment' ? null : 'treatment')}
        >
          Lecz
        </button>
      )}
    </>
  );
}

/** Jedna rana: nagłówek z guzikami, opis i otwarty przy niej formularz leczenia. */
export function InjuryRow({
  injury,
  characterId,
  patientToken,
  mode,
  setMode,
  onLift,
  onRemove,
}: {
  injury: CpredCriticalInjuryRow;
  characterId: string;
  /** Figura pacjenta na scenie; bez niej nie ma kogo opatrzyć. */
  patientToken: TokenView | null;
  /** Tryb, w którym otwarto formularz przy tej ranie. */
  mode: CpredCareMode | null;
  setMode: (mode: CpredCareMode | null) => void;
  onLift: () => void;
  onRemove: () => void;
}) {
  return (
    <li className={`cp-field injury-row${injury.patched ? ' injury-row--patched' : ''}`}>
      <div className="injury-head">
        <span className="injury-name">{injury.name}</span>
        <PatchedChip injury={injury} onLift={onLift} />
        <InjuryChips injury={injury} />
        <CareButtons injury={injury} mode={mode} setMode={setMode} />
        <button
          type="button"
          className="cp-mini-button cp-mini-button--danger"
          title="Usuń ranę (wyleczona albo załatana)"
          aria-label="Usuń ranę (wyleczona albo załatana)"
          onClick={onRemove}
        >
          ✕
        </button>
      </div>
      <p className="injury-effect">{injury.effect}</p>
      {injury.quickFix ? (
        <p className="injury-care" title="Znosi efekt rany do końca dnia — rozstrzyga MG">
          Łatanie: {injury.quickFix}
        </p>
      ) : null}
      {mode !== null &&
        (patientToken ? (
          <TreatInjury
            patient={{
              tokenId: patientToken.id,
              name: patientToken.name,
              characterId,
            }}
            injury={injury}
            mode={mode}
            onClose={() => setMode(null)}
          />
        ) : (
          <p className="injury-care">Ta postać nie stoi na scenie — nie ma kogo opatrzyć.</p>
        ))}
    </li>
  );
}
