import type { creationPreview } from '@vtt/shared';

/**
 * #67 (T8b): przed rzutami i w ich połowie liczby liczyły się z Cech, których
 * jeszcze nie ma (PW 20 przed pierwszym rzutem) — kreska, dopóki wszystkie
 * Cechy nie są ustalone. `luck` stoi tylko w podsumowaniu.
 */
export function DerivedStats({
  preview,
  statsSet,
  luck,
}: {
  preview: ReturnType<typeof creationPreview>;
  statsSet: boolean;
  luck?: number;
}) {
  const rows = [
    ['Punkty Wytrzymałości', preview.hpMax],
    ['Poważnie Ranny', preview.seriousWound],
    ['Przeżywalność', preview.deathSave],
    ['Człowieczeństwo', preview.humanity],
    ...(luck === undefined ? [] : [['Szczęście', luck] as const]),
  ] as const;
  return (
    <dl className="creator-derived">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{statsSet ? value : '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
