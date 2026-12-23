import type { ReactNode } from 'react';
import type { EditorForm } from './form.js';

/**
 * Pola edytora wpisu. Każde czyta i zapisuje jeden klucz formularza, więc
 * wiersz w pliku rodzaju mówi tylko, co to za pole: `<NumberField {...edit}
 * name="sp" label="OB" min={0} max={30} />`.
 */
export interface EditorFieldsProps {
  form: EditorForm;
  patch: (next: Partial<EditorForm>) => void;
}

/** Klucze formularza, w których stoi wartość rodzaju `T`. */
type KeyOf<T> = {
  [K in keyof EditorForm]: EditorForm[K] extends T ? K : never;
}[keyof EditorForm];

interface FieldProps extends EditorFieldsProps {
  name: KeyOf<string>;
  label: ReactNode;
  /** Cały wiersz okna zamiast miejsca w rzędzie. */
  block?: boolean;
  /** Dymek całej etykiety; `title` należy do samego pola. */
  labelTitle?: string;
  title?: string;
}

interface InputProps extends FieldProps {
  placeholder?: string;
  disabled?: boolean;
}

function Labelled({
  label,
  block = false,
  labelTitle,
  children,
}: Pick<FieldProps, 'label' | 'block' | 'labelTitle'> & { children: ReactNode }) {
  return (
    <label className={block ? 'bot-field' : 'bot-field bot-field--inline'} title={labelTitle}>
      {label}
      {children}
    </label>
  );
}

function set(name: keyof EditorForm, value: unknown): Partial<EditorForm> {
  return { [name]: value };
}

export function NumberField({
  form,
  patch,
  name,
  label,
  block,
  labelTitle,
  ...input
}: InputProps & { min?: number; max?: number }) {
  return (
    <Labelled label={label} block={block} labelTitle={labelTitle}>
      <input
        type="number"
        {...input}
        value={form[name]}
        onChange={(event) => patch(set(name, event.target.value))}
      />
    </Labelled>
  );
}

export function TextField({
  form,
  patch,
  name,
  label,
  block,
  labelTitle,
  ...input
}: InputProps & { maxLength?: number }) {
  return (
    <Labelled label={label} block={block} labelTitle={labelTitle}>
      <input
        {...input}
        value={form[name]}
        onChange={(event) => patch(set(name, event.target.value))}
      />
    </Labelled>
  );
}

export type Choice = readonly [value: string, label: ReactNode];

/** Lista `[id, napis]` z listy id i tabeli napisów z `shared`. */
export function choices<K extends string>(
  ids: readonly K[],
  labels: Readonly<Record<K, string>>,
): Choice[] {
  return ids.map((id) => [id, labels[id]]);
}

export function SelectField({
  form,
  patch,
  name,
  label,
  block,
  labelTitle,
  title,
  empty,
  options,
}: FieldProps & {
  /** Napis opcji pustej; bez niego wybór jest obowiązkowy. */
  empty?: string;
  options: readonly Choice[];
}) {
  return (
    <Labelled label={label} block={block} labelTitle={labelTitle}>
      <select
        value={form[name]}
        title={title}
        onChange={(event) => patch(set(name, event.target.value))}
      >
        {empty === undefined ? null : <option value="">{empty}</option>}
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Labelled>
  );
}

export function CheckField({
  form,
  patch,
  name,
  title,
  children,
}: EditorFieldsProps & { name: KeyOf<boolean>; title?: string; children: ReactNode }) {
  return (
    <label className="bot-checkbox" title={title}>
      <input
        type="checkbox"
        checked={form[name]}
        onChange={(event) => patch(set(name, event.target.checked))}
      />
      {children}
    </label>
  );
}

/** Kilka znaczników naraz: rodzaje naboju, miejsca pancerza, haki Programu. */
export function CheckList({
  form,
  patch,
  name,
  options,
}: EditorFieldsProps & { name: KeyOf<string[]>; options: readonly Choice[] }) {
  const picked: readonly string[] = form[name];
  return options.map(([id, text]) => (
    <label key={id} className="bot-checkbox">
      <input
        type="checkbox"
        checked={picked.includes(id)}
        onChange={(event) =>
          patch(
            set(name, event.target.checked ? [...picked, id] : picked.filter((one) => one !== id)),
          )
        }
      />
      {text}
    </label>
  ));
}
