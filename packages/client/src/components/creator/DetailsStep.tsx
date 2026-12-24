import { useState, type ChangeEvent } from 'react';
import type { CpredCreationDraft, PortraitAssetView } from '@vtt/shared';
import { ROLE_GM, UPLOAD_ACCEPT_ATTRIBUTE, uploadRequirementText } from '@vtt/shared';
import { apiUpload } from '../../api.js';
import { usePortraitFrameStyle } from '../../portrait-banner.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import { usePortraitStore } from '../../stores/portraitStore.js';
import { fileRejectionText, uploadErrorText } from '../../uploads.js';
import { PortraitCropButton } from '../PortraitCropEditor.js';
import { PortraitPicker } from '../PortraitPicker.js';
import { useDraftFieldText } from './draft-field.js';

/**
 * Everything the sheet shows before a single number: the street name, the face
 * and whether the character walks onto the map when the wizard closes.
 */
export function DetailsStep({ draft }: { draft: CpredCreationDraft }) {
  const patch = useCreationStore((s) => s.patch);
  const busy = useCreationStore((s) => s.busy);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // Miniatura idzie za kadrem właściciela, tak jak lista postaci i pasek
  // walki — bez tego kreator pokazywał środek obrazu, choć portret był już
  // skadrowany.
  const portraitCrop = usePortraitFrameStyle(draft.portraitUrl ?? null, 1);
  // Local while typed; follows the server after a reload (see useDraftFieldText).
  const nameField = useDraftFieldText(draft.name, draft, 'name');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function uploadPortrait(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const rejection = fileRejectionText(file, 'portrait');
    if (rejection) {
      setUploadError(rejection);
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      // Patrz `CharacterSheet`: jedna trasa, wiersz w puli i kadr na mapie.
      const asset = await apiUpload<PortraitAssetView>('/api/uploads/portrait-assets', file);
      usePortraitStore.getState().applyUpsert(asset);
      await patch({ portraitUrl: asset.url });
      usePortraitStore.getState().openCrop(asset.id);
    } catch (error) {
      setUploadError(uploadErrorText(error, 'portrait'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="creator-step creator-details">
      <label className="creator-name">
        <span>
          Ksywa na Ulicy
          {!nameField.text.trim() && <span className="creator-required"> · wymagana</span>}
        </span>
        {/* Sent on every keystroke, like the sheet saves. Saving on blur alone
            cost „Utwórz postać" a click in 25a: the button is disabled until
            the name reaches the server, so the press that blurred the field
            found it still greyed out. The raw value goes out (the space in a
            two-word ksywa has to survive — that was the 13.08 bug) and the
            server trims when it writes the character. */}
        <input
          type="text"
          data-creation-field="name"
          maxLength={64}
          value={nameField.text}
          placeholder="np. Zgrzyt"
          onFocus={nameField.onFocus}
          onBlur={nameField.onBlur}
          onChange={(event) => {
            nameField.setText(event.target.value);
            nameField.write({ name: event.target.value });
          }}
        />
      </label>

      <div className="creator-portrait">
        {draft.portraitUrl ? (
          <span className="creator-portrait-frame">
            <img
              src={draft.portraitUrl}
              alt="Portret postaci"
              className={portraitCrop ? 'creator-portrait-img--cropped' : undefined}
              {...(portraitCrop ? { style: portraitCrop } : {})}
            />
          </span>
        ) : (
          <span className="creator-portrait-empty">brak portretu</span>
        )}
        {/* Wgranie wprost z kreatora zostaje **tylko MG** (23.08); gracz
            wybiera z puli niżej. Osobna etykieta zamiast arkuszowej
            `cp-portrait-upload`: tamta jest nakładką przypiętą do ramki
            portretu na karcie i tutaj byłaby niewidoczna. */}
        {isGm ? (
          <label className="small-button creator-portrait-upload">
            {uploading ? 'Wgrywanie…' : draft.portraitUrl ? 'Zmień portret' : 'Wgraj portret'}
            <input
              type="file"
              accept={UPLOAD_ACCEPT_ATTRIBUTE}
              title={uploadRequirementText('portrait')}
              onChange={(event) => void uploadPortrait(event)}
              disabled={uploading || busy}
              hidden
            />
          </label>
        ) : null}
        {draft.portraitUrl ? (
          <button
            type="button"
            className="small-button"
            disabled={busy}
            onClick={() => void patch({ portraitUrl: null })}
          >
            Usuń portret
          </button>
        ) : null}
        {/* Kreator jest jedynym miejscem, w którym gracz wybiera twarz (decyzja
            MG z 12.09) — więc i jedynym, w którym warto ją od razu skadrować
            pod mapę. Potem zostaje mu już tylko ten kadr. */}
        <PortraitCropButton portraitUrl={draft.portraitUrl} disabled={busy} />
        {uploadError ? <p className="auth-error">{uploadError}</p> : null}
        <PortraitPicker
          selectedUrl={draft.portraitUrl}
          disabled={busy}
          onPick={(url) => patch({ portraitUrl: url })}
        />
      </div>

      <label className="creator-checkbox">
        <input
          type="checkbox"
          checked={draft.placeToken}
          disabled={busy}
          onChange={(event) => void patch({ placeToken: event.target.checked })}
        />
        <span>
          Postaw żeton na aktywnej scenie
          {/* Graczowi nie zapowiadamy, że MG może podmienić obrazek żetonu —
              ma się przywiązać do swojego portretu (uwaga MG z 18.10). */}
          {isGm ? (
            <span className="creator-hint">
              Portret posłuży za obrazek żetonu, dopóki nie wybierzesz innego.
            </span>
          ) : null}
        </span>
      </label>
    </div>
  );
}
