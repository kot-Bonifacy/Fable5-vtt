import { useState, type ChangeEvent } from 'react';
import {
  type PortraitAssetView,
  cpredSheetDeathSaveTarget,
  CPRED_WOUND_LABELS,
  HUMANITY_MIN,
  ROLE_GM,
  ROLE_RANK_MAX,
  ROLE_RANK_MIN,
  cpredDeathSaveModifier,
  humanityMaxWith,
  cpredSheetWoundCheckPenalty,
  cpredSheetWoundState,
  cpredWoundSuspensionSource,
  UPLOAD_ACCEPT_ATTRIBUTE,
  uploadRequirementText,
  type CpredCharacterData,
} from '@vtt/shared';
import { apiUpload } from '../../api.js';
import { fileRejectionText, uploadErrorText } from '../../uploads.js';
import { flushCharacterSave, queueCharacterSave, updateCharacter } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { usePortraitStore } from '../../stores/portraitStore.js';
import { PortraitPicker } from '../PortraitPicker.js';
import { PortraitCropButton } from '../PortraitCropEditor.js';
import { useCharacterStore, type CharacterSheetView } from '../../stores/characterStore.js';
import { loadDeathSaveCup } from '../../stores/rollStore.js';
import { NumberStepper } from '../NumberStepper.js';
import type { TabProps } from './tab-props.js';
import { parseNumberInput } from './number-input.js';
import { MasterAnimals } from './animal-links.js';

/** Komunikaty karty pod oknem — portret i ksywa dopisują do nich swoje. */
export type SetIssues = (
  updater: (current: Record<string, string>) => Record<string, string>,
) => void;

/** Portret: MG wgrywa plik i wybiera z puli, gracz ustawia tylko kadr na mapie. */
export function PortraitPanel({
  character,
  setIssues,
}: {
  character: CharacterSheetView;
  setIssues: SetIssues;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const [uploading, setUploading] = useState(false);

  async function uploadPortrait(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const rejection = fileRejectionText(file, 'portrait');
    if (rejection) {
      setIssues((current) => ({ ...current, portrait: rejection }));
      return;
    }
    setUploading(true);
    try {
      // Od 12.09 jedna trasa dla każdego portretu: plik ląduje w puli
      // kampanii, dostaje wiersz i **kadr na mapie**, który MG od razu ustawia
      // w oknie otwartym niżej.
      const asset = await apiUpload<PortraitAssetView>('/api/uploads/portrait-assets', file);
      usePortraitStore.getState().applyUpsert(asset);
      queueCharacterSave(character.id, { portraitUrl: asset.url });
      flushCharacterSave(character.id);
      usePortraitStore.getState().openCrop(asset.id);
      setIssues((current) => {
        const next = { ...current };
        delete next.portrait;
        return next;
      });
    } catch (error) {
      setIssues((current) => ({ ...current, portrait: uploadErrorText(error, 'portrait') }));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="cp-panel">
      <div className="cp-field cp-field--notch cp-portrait">
        {character.portraitUrl ? (
          <img src={character.portraitUrl} alt="Portret postaci" />
        ) : (
          <span className="cp-portrait-empty">brak portretu</span>
        )}
        {/* Wgranie własnego pliku zostało **przy MG** (23.08). Od 12.09 przy
            MG została też sama **zmiana** portretu: gracz wybiera twarz raz,
            w kreatorze, i w trakcie rozgrywki już jej nie podmienia (decyzja
            MG). Zostaje mu kadr na mapie — przycisk pod ramką. */}
        {isGm ? (
          <label className="cp-portrait-upload">
            {uploading ? 'Wgrywanie…' : 'Wgraj portret'}
            <input
              type="file"
              accept={UPLOAD_ACCEPT_ATTRIBUTE}
              title={uploadRequirementText('portrait')}
              onChange={(e) => void uploadPortrait(e)}
              disabled={uploading}
              hidden
            />
          </label>
        ) : null}
      </div>
      <div className="cp-portrait-actions">
        <PortraitCropButton portraitUrl={character.portraitUrl} />
        {!isGm && character.portraitUrl ? (
          <span className="cp-portrait-locked">
            Portret wybiera się raz, przy tworzeniu postaci. Zmienia go MG.
          </span>
        ) : null}
      </div>
      {isGm ? (
        <PortraitPicker
          npc={!character.ownerId}
          selectedUrl={character.portraitUrl}
          onPick={async (url) => (await updateCharacter(character.id, { portraitUrl: url })).ok}
        />
      ) : null}
    </div>
  );
}

/** Ranga Zdolności: pole u MG, u gracza liczba — kupuje się ją za PD. */
function AbilityRank({
  ability,
  value,
  onChange,
}: {
  ability: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  return (
    <NumberStepper
      min={ROLE_RANK_MIN}
      max={ROLE_RANK_MAX}
      value={value}
      readOnly={!isGm}
      {...(isGm
        ? {}
        : {
            title: 'Poziom Zdolności kupuje się PD — patrz „Awans” na stronie drugiej.',
          })}
      onChange={onChange}
      label={`Ranga: ${ability}`}
    />
  );
}

/** Ksywa, Rola bieżąca i poprzednie, zwierzęta i notatki. */
export function WhoPanel({
  character,
  data,
  saveData,
  saveName,
}: TabProps & { character: CharacterSheetView; saveName: (value: string) => void }) {
  const registry = useCharacterStore((s) => s.registry);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const role = registry.roles.find((r) => r.id === data.roleId) ?? null;
  return (
    <div className="cp-panel">
      <div className="cp-field cp-field--notch cp-row">
        <span className="cp-label">Ksywa</span>
        <input
          type="text"
          maxLength={64}
          value={character.name}
          onChange={(e) => saveName(e.target.value)}
          aria-label="Ksywa"
        />
      </div>
      <div className="cp-field cp-row">
        <span className="cp-label">Rola</span>
        {/* Etap 29a: Rolę i rangę pisze MG albo płatny awans. Gracz, który
            przełącza Rolę pod zachowaną rangą, dostaje inną Zdolność
            Specjalną na tym samym poziomie za darmo. */}
        <select
          value={data.roleId ?? ''}
          disabled={!isGm}
          title={isGm ? undefined : 'Rolę zmienia MG.'}
          onChange={(e) =>
            saveData({ roleId: e.target.value === '' ? null : e.target.value }, 'roleId')
          }
          aria-label="Rola"
        >
          <option value="">— brak —</option>
          {registry.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <div className="cp-field cp-row cp-ability">
        <span className="cp-label">
          Zdolność
          <br />
          Specjalna
        </span>
        <span className="cp-ability-name" title={role?.ability ?? ''}>
          {role?.ability ?? '—'}
        </span>
        {role && (
          <span className="cp-rank" title="Ranga zdolności roli">
            <AbilityRank
              ability={role.ability}
              value={data.roleAbilityRank}
              onChange={(value) => saveData({ roleAbilityRank: value }, 'roleAbilityRank')}
            />
          </span>
        )}
      </div>
      {/* Etap 29b: Role, którymi postać była wcześniej. „Cały czas możesz
          podnosić poziom Zdolności Specjalnej poprzedniej Roli i korzystać
          z oferowanych przez nią korzyści" (s. 143) — więc stoją w tym samym
          miejscu, co bieżąca, a nie w archiwum na końcu karty. Rangę pisze
          MG albo płatny awans; zmienia się Rolę w „Awansie" na stronie
          drugiej, bo to zakup. */}
      {data.formerRoles.map((entry) => {
        const former = registry.roles.find((r) => r.id === entry.roleId) ?? null;
        if (!former) return null;
        return (
          <div key={entry.roleId} className="cp-field cp-row cp-ability cp-ability--former">
            <span className="cp-label" title="Rola, którą ta postać była wcześniej">
              {former.name}
            </span>
            <span className="cp-ability-name" title={former.ability}>
              {former.ability}
            </span>
            <span className="cp-rank" title="Ranga zdolności poprzedniej roli">
              <AbilityRank
                ability={former.ability}
                value={entry.rank}
                onChange={(value) =>
                  saveData(
                    {
                      formerRoles: data.formerRoles.map((row) =>
                        row.roleId === entry.roleId ? { ...row, rank: value } : row,
                      ),
                    },
                    'formerRoles',
                  )
                }
              />
            </span>
          </div>
        );
      })}
      <MasterAnimals masterId={character.id} />
      <div className="cp-field cp-notes">
        <span className="cp-label">Notatki</span>
        <textarea
          maxLength={10_000}
          value={data.notes}
          placeholder="Ścieżka życia, kontakty, wrogowie, cele…"
          onChange={(e) => saveData({ notes: e.target.value }, 'notes')}
          aria-label="Notatki"
        />
      </div>
    </div>
  );
}

export function HumanityPanel({ data, saveData }: TabProps) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const humanityCeiling = humanityMaxWith(data.stats, data.cyberware);

  // Człowieczeństwo zostaje polem do wpisania: sięga 100, a strzałki mają sens
  // do dwóch cyfr (decyzja MG z 06.09).
  function setHumanity(event: ChangeEvent<HTMLInputElement>) {
    const value = parseNumberInput(event);
    if (value === undefined) return;
    // Serwer odmawia graczowi wzrostu (31.10.2026) — nie wysyłamy łaty na pewną odmowę.
    if (!isGm && value > data.humanityCurrent) return;
    saveData({ humanityCurrent: value }, 'humanityCurrent');
  }

  return (
    <div className="cp-panel">
      <div
        className="cp-field cp-field--notch cp-pool"
        title="Człowieczeństwo: obecne z maksymalnego. Maksimum to EMP bazowe × 10 minus 2 za każdą cyborgizację (4 za borgizację)."
      >
        <span className="cp-label">Człowieczeństwo</span>
        <span className="cp-pool-value">
          <input
            type="number"
            min={HUMANITY_MIN}
            max={isGm ? humanityCeiling : data.humanityCurrent}
            value={data.humanityCurrent}
            onChange={setHumanity}
            aria-label="Człowieczeństwo"
            {...(isGm
              ? {}
              : {
                  title:
                    'Ręką możesz Człowieczeństwo tylko zmniejszyć — odzyskuje się je terapią albo u MG.',
                })}
          />
          <span className="cp-of">z</span>
          <span className="cp-pool-max">{humanityCeiling}</span>
        </span>
      </div>
    </div>
  );
}

/** Pasek stanu ran: kara, co ją zawiesza i Test Przeżywalności. */
export function WoundAlert({
  character,
  data,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const wound = cpredSheetWoundState(data);
  const woundPenalty = cpredSheetWoundCheckPenalty(data);
  const woundSuspendedBy = cpredWoundSuspensionSource(data);
  if (wound === 'healthy') return null;
  return (
    <p className={`cp-alert${wound === 'mortal' ? '' : ' cp-alert--muted'}`}>
      <strong>{CPRED_WOUND_LABELS[wound]}</strong>
      {woundPenalty !== 0 && <span>−{Math.abs(woundPenalty)} do wszystkich testów</span>}
      {wound === 'serious' && woundSuspendedBy !== null && (
        <span title="Kara −2 za Poważnie Rannego jest zawieszona — stan zostaje.">
          kary zawiesza {woundSuspendedBy}
        </span>
      )}
      {wound === 'mortal' && data.cryo && (
        <span title="Pacjent w worku kriopompy nie rzuca przeciw śmierci (s. 353).">
          w kriośnie — bez Testu Przeżywalności
        </span>
      )}
      {wound === 'mortal' && !data.cryo && (
        <button
          type="button"
          title={`Rzuć 1k10 pod BC ${cpredSheetDeathSaveTarget(data)}. Każdy kolejny test i każde trafienie atakiem są o 1 trudniejsze. W walce rzucasz raz, na początku swojej tury.`}
          onClick={() => loadDeathSaveCup(character.id, character.name, data, registry)}
        >
          Test Przeżywalności
          {cpredDeathSaveModifier(data) > 0 ? ` (+${cpredDeathSaveModifier(data)})` : ''}
        </button>
      )}
    </p>
  );
}
