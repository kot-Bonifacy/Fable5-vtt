/**
 * CP RED sheet data stored in the character's JSON column. `schemaVersion`
 * gates future migrations (stages 12/22 add fields). Validation lives here so
 * the server and the client reject the same inputs with the same Polish
 * messages.
 *
 * Version 2 (stage 15) added armor locations with ablated SP, the list of
 * Critical Injuries and the Death Save counter. Older rows simply lack those
 * keys — `parseCharacterData` fills them in, so no data migration is needed.
 */

export const CPRED_SCHEMA_VERSION = 2;

export const ROLE_RANK_MIN = 1;
export const ROLE_RANK_MAX = 10;
export const EDDIES_MAX = 10_000_000;
export const NOTES_MAX_LENGTH = 10_000;
/**
 * Three short prose fields the official sheet prints and the model did not know
 * until stage 27b: „Uzależnienia" beside the Critical Injuries, „Styl" and
 * „Amunicja" in the equipment column. All three are lines on paper, not
 * mechanics — nothing reads them but the sheet — so one modest cap serves them.
 */
export const SHEET_LINE_MAX_LENGTH = 400;
export const ITEM_ROWS_MAX = 40;
export const ITEM_NAME_MAX_LENGTH = 64;
export const ITEM_NOTES_MAX_LENGTH = 200;
export const ITEM_FIELD_MAX_LENGTH = 32;
export const ITEM_QTY_MAX = 999;
export const CRITICAL_INJURY_ROWS_MAX = 12;
export const CRITICAL_INJURY_EFFECT_MAX_LENGTH = 400;
/** Levels the rulebook's Reputation table prints (s. 193, stage 23c). */
export const REPUTATION_LEVEL_MIN = 1;
export const REPUTATION_LEVEL_MAX = 10;
/** Deeds one sheet may carry. Generous — it is a career, not an inventory. */
export const REPUTATION_SOURCE_ROWS_MAX = 30;
export const REPUTATION_NOTE_MAX_LENGTH = 160;
/** Death Saves already taken — the counter only grows while at 0 HP. */
export const DEATH_SAVES_MAX = 20;

/** „Fizyka", „Karate", „Watson" — one line, not an essay. */
export const SKILL_SPECIALTY_MAX_LENGTH = 60;

/** Najdłuższa nazwa kalibru, jaką przyjmuje walidacja wiersza. */
export const CPRED_CALIBRE_MAX_LENGTH = 40;

/** Rounds a magazine may hold on the sheet — the compendium's own cap. */
export const WEAPON_AMMO_MAX = 500;

/**
 * Attachments one weapon row may carry — the rulebook's three slots, plus the
 * one a Technik's Ulepszanie adds (etap 71d1, `CPRED_WEAPON_SLOTS_CEILING`).
 */
export const WEAPON_ATTACHMENTS_MAX = 4;

/** Ile dni działa jedna dawka Antybiotyku (s. 150). */
export const CPRED_ANTIBIOTIC_DAYS = 7;

/** Etap 79d1 (B4): ile czipów karta pamięta — dużo więcej, niż mieści ciało. */
export const CPRED_KNOWN_CHIPS_MAX = 64;

/** Pamięć czipów z karty: napisy do 160 znaków, bez powtórzeń, z limitem. */
/** Etap 80: ile prób wycięcia pamięta ciało — z zapasem na drużynę i jej NPC-e. */
export const CPRED_HARVEST_TRIED_MAX = 32;

/** Slots a deck may offer — the rulebook's best is 9, plus room for upgrades. */
export const CYBERDECK_SLOTS_MAX = 16;

/** Cap on the „Punkty Doświadczenia" box — a campaign never gets near it. */
export const IMPROVEMENT_POINTS_MAX = 99_999;
