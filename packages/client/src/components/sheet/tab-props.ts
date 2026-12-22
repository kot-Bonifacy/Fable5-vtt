import type { CpredCharacterData } from '@vtt/shared';

export interface TabProps {
  data: CpredCharacterData;
  saveData: (patch: Partial<CpredCharacterData>, fieldKey: string) => void;
}
