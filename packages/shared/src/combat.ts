/**
 * Combat tracker — core VTT state (stage 14).
 *
 * Deliberately system-agnostic: the tracker knows participants, their
 * initiative values and whose turn it is. What "initiative" means (CP RED:
 * `1d10 + REF`, ties broken by REF and finally by a re-roll) is supplied by
 * the game system through the server's sheet adapter, so a future RPG system
 * only replaces the formula, never this file.
 */

/** Hard cap on participants — one fight at one table, not a battle simulator. */
export const MAX_COMBATANTS = 40;

/** Bounds for a manually typed initiative value. */
export const COMBAT_INITIATIVE_MIN = -20;
export const COMBAT_INITIATIVE_MAX = 99;

/**
 * One consumable of a turn, as the tracker paints it (stage 14b).
 *
 * The core knows only „this participant has `used` of `max` of something the
 * system calls `label`". What the something *is* — a Move Action, an Attack
 * Action, the two attacks an LA 2 weapon fits into one — is entirely the game
 * system's business, exactly like `tieBreak` above is REF only in CP RED.
 */
export interface TurnResourceView {
  id: string;
  label: string;
  used: number;
  max: number;
  /**
   * Why this resource cannot be used at all, in the system's own words („Uraz
   * kręgosłupa: w kolejnej Turze nie możesz wykonać Akcji").
   *
   * Absent when nothing is blocking it — and a resource merely *spent* is not
   * blocked. The difference is the whole point: both paint the pip as used, but
   * only one of them can tell the button underneath why it refuses.
   */
  blocked?: string;
}

/**
 * A continuous consumable of a turn — pips cannot express „7,5 z 12 m"
 * (stage 14c). Still system-agnostic: the core paints a number, a maximum and
 * whatever unit the system names, and knows nothing about metres or RUCH.
 */
export interface TurnDistanceView {
  label: string;
  used: number;
  max: number;
  /** Unit suffix as the system writes it („m"). */
  unit: string;
  /** The mover declared hard going — the system charges double per unit. */
  hard?: boolean;
  /** Why the maximum is what it is („Pancerz −2 · Złamana noga −4"). */
  note?: string;
  /**
   * Distance the participant could still buy by trading something else away,
   * and what the system calls that trade („Bieg").
   *
   * Absent when the trade is no longer on the table. The core knows only „this
   * many more units are available at a price"; which resource pays for them is
   * the system's business (CP RED: the turn's one Action buys a second Move
   * Action, s. 168). The map draws it as a second reach band so a player can
   * see how far this turn goes *at most* before they commit to a route.
   */
  extra?: {
    label: string;
    max: number;
    /**
     * Co ten handel kosztuje, zdaniem systemu (etap 54) — mapa mówi je przy
     * pierwszym kliku w drugi pas, zanim drugi klik go weźmie.
     */
    hint?: string;
  };
}

/** A participant's turn budget, filled in by the active game system. */
export interface TurnBudgetView {
  resources: TurnResourceView[];
  /** Distance left this turn; absent when the system does not measure one. */
  distance?: TurnDistanceView;
  /** What the Action went to, e.g. „Atak: Ciężki pistolet + Maczeta". */
  note?: string;
  /**
   * How far past the budget this participant has gone. Only the GM's own NPCs
   * can get here — a player's action is refused instead of counted.
   */
  overspent?: number;
  /** A one-shot pass from the GM is waiting to be used („przepuść"). */
  bypass?: boolean;
  /**
   * A roll the system wants before this participant may spend anything (CP RED:
   * the Death Save of a Mortally Wounded turn). The core only carries it — the
   * id is the system's, and so is the button that answers it.
   */
  pendingRoll?: { id: string; label: string };
  /**
   * Once-per-turn things this turn has already used, by id (`TURN_ONCE_*`).
   * The system decides what is limited; the core only asks before offering it
   * again — the chase „Zderzenie” bar drops „Taranuj” after `TURN_ONCE_RAM`.
   */
  onceUsed?: string[];
}

/** `TurnBudgetView.onceUsed`: the driver already rammed this turn (06.11.2026). */
export const TURN_ONCE_RAM = 'ram';

/**
 * „Wstrzymanie Akcji" — the Action is reserved rather than spent, so the
 * participant may still act after their turn ends (s. 168). The declaration is
 * core tracker data: it is a statement about the initiative queue, and firing
 * it moves the participant inside that queue.
 */
export interface HeldActionView {
  /** What will make the held Action happen; null when a queue value was named. */
  trigger: string | null;
  /** Initiative value the participant will drop to; null when a trigger was described. */
  initiative: number | null;
  /**
   * „Działam teraz" was said (19.10.2026): the held Action goes in right after
   * the turn being played. Absent while the hold still waits.
   */
  ready?: true;
}

/**
 * A grapple this participant is part of (stage 14d).
 *
 * Core tracker data for the same reason the initiative queue is: it is a
 * statement about *participants*, and it ends when the fight does. What being
 * held costs — the −2, the lost Move Action, the two-handed weapons — is the
 * game system's business and never reaches this file.
 *
 * The other side is named, so a hidden participant's row must be scrubbed
 * before a player sees it (`filterCombatForPlayer`): the name would betray
 * somebody the player cannot see.
 */
export interface GrappleView {
  /** `attacker` holds; `defender` is being held. */
  role: 'attacker' | 'defender';
  /** The participant on the other end. */
  otherId: string;
  otherName: string;
  /** The Attacker is using the Held one as cover (stage 14d). */
  shield?: boolean;
  /** Rounds of choking in a row — the tracker warns before the third. */
  chokeStreak?: number;
}

/** One participant of a combat, as delivered to a client. */
export interface CombatantView {
  id: string;
  /**
   * Figure this row stands for; null for a participant with no body in the
   * Soma — so far only a Black ICE fighting in the Net (stage 26c), which takes
   * its place in the queue („o jeden punkt wyżej", s. 205) without standing
   * anywhere on the map. Anything that needs a figure skips such a row.
   */
  tokenId: string | null;
  /**
   * Name and portrait are denormalized from the token so a tracker row still
   * renders while the token layer is catching up (scene switch, resync).
   */
  name: string;
  /**
   * The GM's alias for the figure, when it has one — what the table is told
   * instead of `name`, exactly as on the map (`TokenView.publicName`).
   *
   * Private: `filterCombatForPlayer` swaps it into `name` and drops the field,
   * so a player's tracker never carries the real one. Absent for almost every
   * row, since almost every figure is known by its own name.
   */
  publicName?: string;
  imageUrl: string | null;
  /** Rolled initiative; null = not rolled yet (sorts last). */
  initiative: number | null;
  /** Secondary sort supplied by the system (CP RED: REF); null = unknown. */
  tieBreak: number | null;
  /** Manual position inside a tie group — set by the GM's drag. */
  order: number;
  /** Player controlling the participant (token owner or sheet owner). */
  ownerId: string | null;
  /** GM-only: this participant is hidden from players. Never sent to them. */
  hidden?: boolean;
  /**
   * What is left of this participant's turn (stage 14b); absent before the
   * fight starts. Safe to send to everyone who can see the row at all —
   * a hidden participant is dropped whole, budget included.
   */
  turn?: TurnBudgetView;
  /** Declared „Wstrzymanie Akcji", until it fires or the round ends. */
  held?: HeldActionView;
  /** The Hold this participant is in, if any (stage 14d). */
  grapple?: GrappleView;
  /**
   * Ready sentences their *next* turn will start already missing (stage 14e) —
   * „Uraz kręgosłupa: w tej turze nie wykonujesz Akcji". Shown before the turn
   * begins on purpose: a GM planning the round needs to know the NPC they were
   * counting on is about to lose their Action.
   */
  owes?: string[];
  /**
   * Out of the fight for good — the system says so (CP RED: „Martwy",
   * 17.10.2026, decyzja MG). The row stays in the combat, initiative and all,
   * so taking the status off brings it back where it stood; until then the
   * queue steps over it and the initiative strip leaves it off.
   */
  out?: true;
  /**
   * Fights for the party: a player's participant or a companion bot's
   * (17.10.2026). The rest is the GM's side — what „Przeciwnicy pokonani"
   * counts. Not an enemy/ally setting: nobody picks it, it follows the sheet.
   */
  party?: true;
}

/**
 * Figures the game system has promised the fight but not yet delivered
 * (stage 30c).
 *
 * Not a participant: it has no initiative, no turn and no body on the map — it
 * is a note on the tracker saying that in three rounds there will be four more
 * people in this room. The system decides what fills it (CP RED: „Wsparcie");
 * the tracker only paints the row and counts the rounds down.
 */
export interface ReinforcementView {
  id: string;
  /** What the tracker paints — the system's own words for who is coming. */
  label: string;
  /** How many figures will arrive. */
  count: number;
  /** Round they step onto the map at. */
  round: number;
  /**
   * A question the system wants the GM to answer before they arrive, or absent
   * when it has none. Rendered as a prompt on the row; answering it is a system
   * event, and the tracker never reads the answer.
   */
  question?: string;
}

/** A combat as one viewer sees it (players never receive hidden participants). */
export interface CombatView {
  id: string;
  sceneId: string;
  /** 0 = participants gathered, round 1 has not started yet. */
  round: number;
  /** Whose turn it is; null before the start or when hidden from this viewer. */
  activeCombatantId: string | null;
  /** Already sorted by `compareCombatants`. */
  combatants: CombatantView[];
  /** On their way but not here yet (stage 30c); absent when nothing is coming. */
  reinforcements?: ReinforcementView[];
  /**
   * Starcie założone, bo drużyna zobaczyła wroga (etap 56). Tylko u MG —
   * `filterCombatForPlayer` go zdejmuje. Dopóki trwa runda 0, gracze stoją.
   */
  sighting?: CombatSightingView;
}

/** Kto kogo zobaczył (etap 56): figury drużyny i zauważeni wrogowie. */
export interface CombatSightingView {
  spotterIds: string[];
  foeIds: string[];
  /**
   * Wykrycie w Sieci (decyzja MG z 14.11): starcie założyła obrona Sieci, nie
   * czyjeś oczy. `spotterIds` to wtedy figury wykrytych netrunnerów, `foeIds`
   * zostaje puste (LOD i Demon nie mają figur).
   */
  net?: CombatNetSighting;
  /**
   * Atak poza walką (etap 82, decyzja MG z 10.12): starcie założył strzał,
   * cios albo Pochwycenie, a nie czyjeś oczy. Jeden wpis na atak.
   */
  attacks?: CombatAttackSighting[];
}

/** Kto kogo zaatakował poza walką — tylko w widoku MG, jak całe `sighting`. */
export interface CombatAttackSighting {
  /** Figura atakującego; `null` — strzał z urządzenia w cudzych rękach. */
  attackerId: string | null;
  targetIds: string[];
}

/** Co w Sieci zaczęło starcie — tylko w widoku MG, jak całe `sighting`. */
export interface CombatNetSighting {
  /** Nazwy LOD-ów i Demonów, które wykryły netrunnera. */
  foes: string[];
  /** Maskowanie się nie udało — ślady zostały na piętrze. */
  traces: boolean;
}

/**
 * Server → GM `combat:joined` (etap 56): wrogowie zauważeni w trwającej walce
 * dołączyli sami, z inicjatywą rzuconą przez serwer.
 */
export interface CombatJoinedBroadcast {
  sceneId: string;
  tokenIds: string[];
}

/** Where the turn pointer lands after a step. */
export interface TurnPointer {
  round: number;
  activeCombatantId: string | null;
}

function initiativeRank(value: number | null): number {
  return value === null ? Number.NEGATIVE_INFINITY : value;
}

/**
 * Display order: highest initiative first, everything else decided by the
 * manual position. Unrolled participants sit at the bottom.
 *
 * The system's tie-breaker is deliberately absent here — it is applied once,
 * when positions are (re)assigned after a roll (`resolveInitiativeOrder`), so
 * that the GM's drag afterwards has the final say inside a tie. Initiative
 * itself always wins: someone who rolled higher can never be dragged below
 * someone who rolled lower, only given a different number.
 */
export function compareCombatants(a: CombatantView, b: CombatantView): number {
  const byInitiative = initiativeRank(b.initiative) - initiativeRank(a.initiative);
  if (byInitiative !== 0) return byInitiative;
  return a.order - b.order;
}

export function sortCombatants(combatants: CombatantView[]): CombatantView[] {
  return [...combatants].sort(compareCombatants);
}

/**
 * The order positions are renumbered to after initiative changes: initiative,
 * then the system's tie-breaker (CP RED: REF), then the previous manual
 * position — so a drag between two genuinely tied participants survives every
 * later renumbering.
 */
export function resolveInitiativeOrder(combatants: CombatantView[]): CombatantView[] {
  return [...combatants].sort((a, b) => {
    const byInitiative = initiativeRank(b.initiative) - initiativeRank(a.initiative);
    if (byInitiative !== 0) return byInitiative;
    const byTieBreak = initiativeRank(b.tieBreak) - initiativeRank(a.tieBreak);
    if (byTieBreak !== 0) return byTieBreak;
    return a.order - b.order;
  });
}

/**
 * Participants sharing both initiative and tie-breaker — a genuine tie that
 * RAW resolves with a re-roll („Remisy należy rozstrzygnąć ponownym rzutem",
 * s. 168). Groups of one are not returned.
 */
export function findInitiativeTies(combatants: CombatantView[]): CombatantView[][] {
  const groups = new Map<string, CombatantView[]>();
  for (const combatant of combatants) {
    if (combatant.initiative === null) continue;
    const key = `${combatant.initiative}:${combatant.tieBreak ?? 'x'}`;
    const group = groups.get(key);
    if (group) group.push(combatant);
    else groups.set(key, [combatant]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

export function activeCombatant(combat: CombatView): CombatantView | null {
  if (!combat.activeCombatantId) return null;
  return combat.combatants.find((c) => c.id === combat.activeCombatantId) ?? null;
}

/**
 * Advances the turn. The first step starts round 1 on the highest initiative;
 * stepping past the last participant opens the next round from the top. An
 * active participant that vanished (killed, removed) restarts the round order
 * rather than stalling the tracker.
 */
export function nextTurn(combat: CombatView): TurnPointer {
  const ordered = sortCombatants(combat.combatants);
  const first = ordered.find(inPlay);
  if (!first) return { round: combat.round, activeCombatantId: null };
  if (combat.round === 0 || combat.activeCombatantId === null) {
    return { round: Math.max(1, combat.round), activeCombatantId: first.id };
  }
  const index = ordered.findIndex((c) => c.id === combat.activeCombatantId);
  if (index === -1) return { round: combat.round, activeCombatantId: first.id };
  // Counted from the active row's own seat, so one who has just dropped out on
  // their turn still hands it to whoever sat after them.
  const next = ordered.slice(index + 1).find(inPlay);
  if (next) return { round: combat.round, activeCombatantId: next.id };
  return { round: combat.round + 1, activeCombatantId: first.id };
}

/**
 * A late initiative in round 1 (decyzja MG z 06.11.2026, rozegranie „Zastawu”):
 * the GM pressed „Rozpocznij walkę” before a player threw the cup, and the
 * throw that came later sorts *above* the turn being played. Counting on from
 * the active seat would skip them until round 2, so the queue owes them a turn
 * right after this one. Returns the first such participant (highest seat), or
 * null. A participant whose turn has begun at least once (`turn` present)
 * already played round 1; one dropped out of the fight is not owed anything,
 * and neither is a bodiless one (a Demon or Black ICE plays from its run, not
 * from the pointer, so its `turn` stays empty for good).
 *
 * Round 1 only: later rounds keep their plain order, where a newcomer's seat
 * counts from the next round as it always did.
 */
export function lateRoundOneTurn(combat: CombatView): string | null {
  if (combat.round !== 1 || combat.activeCombatantId === null) return null;
  const ordered = sortCombatants(combat.combatants);
  const index = ordered.findIndex((c) => c.id === combat.activeCombatantId);
  if (index <= 0) return null;
  const late = ordered
    .slice(0, index)
    .find((c) => inPlay(c) && c.tokenId !== null && c.initiative !== null && c.turn === undefined);
  return late ? late.id : null;
}

/**
 * The turn that starts at `fromId`'s own seat — where the queue picks up after
 * a fired held Action (19.10.2026). The holder acted out of their seat, so the
 * queue does not count on from them: it goes back to whoever the hold stepped
 * in front of. A row that has dropped out since hands it to whoever sat after
 * it; one gone from the fight altogether leaves only the plain next step.
 */
export function turnFrom(combat: CombatView, fromId: string, round: number): TurnPointer {
  const ordered = sortCombatants(combat.combatants);
  const index = ordered.findIndex((c) => c.id === fromId);
  if (index === -1) return nextTurn(combat);
  const from = ordered.slice(index).find(inPlay);
  if (from) return { round, activeCombatantId: from.id };
  const first = ordered.find(inPlay);
  return { round: round + 1, activeCombatantId: first ? first.id : null };
}

/** Steps back one turn; never before round 1's first participant. */
export function previousTurn(combat: CombatView): TurnPointer {
  const ordered = sortCombatants(combat.combatants);
  const playing = ordered.filter(inPlay);
  const first = playing[0];
  const last = playing[playing.length - 1];
  if (!first || !last) return { round: combat.round, activeCombatantId: null };
  if (combat.round === 0) return { round: combat.round, activeCombatantId: null };
  const index = ordered.findIndex((c) => c.id === combat.activeCombatantId);
  if (index === -1) return { round: combat.round, activeCombatantId: last.id };
  const before = ordered.slice(0, index).filter(inPlay);
  const previous = before[before.length - 1];
  if (previous) return { round: combat.round, activeCombatantId: previous.id };
  if (combat.round > 1) return { round: combat.round - 1, activeCombatantId: last.id };
  return { round: 1, activeCombatantId: first.id };
}

/**
 * Everyone on the GM's side of a running fight is out of it (17.10.2026,
 * zlecenie MG) — the GM is asked whether to end the fight. Only the dead count:
 * an unconscious foe may still be finished off or questioned. A fight without
 * any GM-side participant was never one against foes, so it does not ask.
 */
export function foesDefeated(combat: CombatView): boolean {
  if (combat.round === 0) return false;
  const foes = combat.combatants.filter((combatant) => combatant.party !== true);
  return foes.length > 0 && foes.every((combatant) => !inPlay(combatant));
}

/** Whether the queue still hands this participant turns (`CombatantView.out`). */
function inPlay(combatant: CombatantView): boolean {
  return !combatant.out;
}

/**
 * The player-facing view: hidden participants are removed entirely — their
 * existence must not leak, so the payload simply has fewer rows (the same rule
 * as hidden tokens in stage 05). When the hidden participant is the one acting,
 * players see the round without an active row rather than a placeholder that
 * would betray that someone is there.
 */
export function filterCombatForPlayer(combat: CombatView): CombatView {
  const visibleIds = new Set(
    combat.combatants.filter((c) => c.hidden !== true).map((combatant) => combatant.id),
  );
  // What each row may be called at the table, so a Hold names the other end
  // the same way the tracker and the map do.
  const shownNames = new Map(combat.combatants.map((c) => [c.id, c.publicName ?? c.name] as const));
  const combatants = combat.combatants
    .filter((combatant) => combatant.hidden !== true)
    .map(({ hidden: _hidden, publicName, ...rest }) => {
      // The alias replaces the name outright — it does not travel beside it.
      const shown = { ...rest, name: publicName ?? rest.name };
      // A Hold naming somebody the player cannot see would announce them by
      // name. The row keeps its budget and loses only the relation.
      if (shown.grapple && !visibleIds.has(shown.grapple.otherId)) {
        const { grapple: _grapple, ...withoutGrapple } = shown;
        return withoutGrapple;
      }
      if (shown.grapple) {
        return {
          ...shown,
          grapple: {
            ...shown.grapple,
            otherName: shownNames.get(shown.grapple.otherId) ?? shown.grapple.otherName,
          },
        };
      }
      return shown;
    });
  const activeVisible = combatants.some((c) => c.id === combat.activeCombatantId);
  // Reinforcements stay: somebody at this table called them on an open radio,
  // and „help is four rounds away" is the whole reason the rule is worth having.
  // The GM's own question does not — deciding which second group turns up is
  // not a decision a player is being asked to make.
  const reinforcements = combat.reinforcements?.map(({ question: _question, ...rest }) => rest);
  return {
    id: combat.id,
    sceneId: combat.sceneId,
    round: combat.round,
    activeCombatantId: activeVisible ? combat.activeCombatantId : null,
    combatants,
    ...(reinforcements && reinforcements.length > 0 ? { reinforcements } : {}),
  };
}

/** Server → client state of one scene's combat (`null` = no fight running). */
export interface CombatUpdateBroadcast {
  /** Present only on campaign-wide broadcasts (active scene, public view). */
  seq?: number;
  sceneId: string;
  combat: CombatView | null;
}

/** GM starts a fight with the selected tokens of a scene. */
export interface CombatStartPayload {
  /** Defaults to the socket's viewed scene. */
  sceneId?: string;
  tokenIds: string[];
}

/** GM adds reinforcements to a running fight. */
export interface CombatAddPayload {
  tokenIds: string[];
}

export interface CombatantIdPayload {
  combatantId: string;
}

/** GM types an initiative value by hand (statists without a sheet). */
export interface CombatInitiativePayload {
  combatantId: string;
  /** null clears the value — the participant drops to the bottom. */
  initiative: number | null;
}

/**
 * GM rolls for every figure nobody owns (players roll their own with the cup);
 * `rerollAll` also re-rolls values already there.
 */
export interface CombatRollAllPayload {
  rerollAll?: boolean;
}

/** GM re-rolls one tie group (RAW resolution of a tie). */
export interface CombatRerollTiePayload {
  combatantIds: string[];
}

/** GM drags the tracker into a new order (ids in the intended order). */
export interface CombatOrderPayload {
  combatantIds: string[];
}

/**
 * A participant spends part of their turn on a catalogued action (stage 14b).
 *
 * The action id belongs to the game system's catalogue — the core only carries
 * it. `combatantId` is optional for a player: the server resolves it to the
 * participant they control, so nobody can spend somebody else's budget.
 */
export interface CombatActionPayload {
  combatantId?: string;
  actionId: string;
  /** Free-text detail shown on the chat line („wyważam drzwi"). */
  note?: string;
}

/** GM lets one refused action through — a single-use pass („przepuść"). */
export interface CombatAllowPayload {
  combatantId: string;
  /** Chat card the refusal landed on, so it can be marked as passed. */
  messageId?: number;
}

/**
 * Kod odmowy wydatku MG poza budżetem tury (19.10.2026). Serwer nie przepuszcza
 * go już po cichu: zapamiętuje intencję, wysyła MG `combat:overspend-ask`
 * i odpowiada tym kodem. Klient nie pokazuje go jako odmowy — pytanie stoi
 * w osobnym pasku.
 */
export const GM_OVER_BUDGET = 'GM_OVER_BUDGET';

/** `combat:overspend-ask` — pytanie do MG, zanim jego figura wyjdzie poza budżet. */
export interface CombatOverspendAsk {
  askId: string;
  /** Nazwa figury, jak ją podaje stół („Zbir 2”). */
  actorName: string;
  /** Zdanie odmowy, które dostałby gracz („Nie masz już Akcji w tej turze.”). */
  reason: string;
}

/** `combat:overspend` — „Wykonaj poza budżetem”: serwer powtarza zapamiętaną intencję. */
export interface CombatOverspendPayload {
  askId: string;
}

/**
 * Declaring „Wstrzymanie Akcji": either a described trigger or a value in the
 * initiative queue (RAW allows both), plus the intended target of the action.
 */
export interface CombatHoldPayload {
  combatantId?: string;
  trigger?: string;
  initiative?: number | null;
}

/**
 * „Działam teraz" (19.10.2026): the held Action goes in as soon as the running
 * turn ends. The holder's own player may say it, or the GM.
 */
export interface CombatHoldReleasePayload {
  combatantId: string;
}

/**
 * „Następna tura” with the turn the sender is looking at (stage 70e).
 *
 * A client presents the queue behind the dice, so while a Black ICE's or a
 * Demon's Turn is still rolling on the GM's screen, the server's pointer has
 * long moved on to the next participant. A GM's click on what they see would
 * then skip somebody who has not played. The server refuses a GM's step whose
 * `activeCombatantId` / `round` no longer match (`TURN_MOVED_ON`); without the
 * fields (raw sockets, tests) nothing is compared.
 */
export interface CombatNextPayload {
  activeCombatantId?: string | null;
  round?: number;
}

/** GM hands a participant their whole turn back (the escape hatch). */
export interface CombatResetTurnPayload {
  combatantId: string;
}

/**
 * The mover declares that this turn's going is hard — swimming, climbing,
 * rubble (stage 14c). The player says it, the GM sees it, and the system
 * decides what it costs.
 */
export interface CombatTerrainPayload {
  combatantId?: string;
  hard: boolean;
}

/**
 * The GM sets — or lifts — a status that costs its carrier something every turn
 * (stage 14e): fire, poison, drowning.
 *
 * One event for both halves because at the table it is one decision: „pali się,
 * i to mocno". The intensity travels as a plain number and the server decides
 * whether that status accepts one at all (drowning reads BODY, and no dial can
 * overwrite it).
 */
export interface TokenEffectPayload {
  tokenId: string;
  /** Status id from the registry (`on-fire`, `poisoned`, `drowning`). */
  statusId: string;
  /** false takes the status off and forgets its number. */
  active: boolean;
  /** Damage per turn, for the statuses that accept a dial; null = the default. */
  damage?: number | null;
}

/**
 * The GM ends a timed effect by hand (stage 16h) — „Minęła minuta".
 *
 * Both lists in one call because one round put them there in one sentence:
 * a flashbang leaves two Critical Injuries, a sleep round two statuses, and
 * clearing them one at a time would leave a figure half-blind for a click.
 *
 * Not the same event as `token:effect`: that one is the GM *deciding* a status,
 * this one is a duration running out. They differ in what may be refused —
 * only a wound that carries a timer may be healed this way.
 */
export interface EffectExpirePayload {
  tokenId: string;
  /** Timed statuses to lift („Powalony", „Nieprzytomny"). */
  statusIds?: string[];
  /** Timed Critical Injuries to heal, by compendium id. */
  injuryIds?: string[];
  /** The damage card the button was pressed on, so it stops offering it. */
  messageId?: number;
}

/**
 * Pochwycenie, or wrestling free of one (stage 14d). Both are the same opposed
 * test from the tracker's point of view: somebody spends an Action, rolls, and
 * the Hold either starts or ends.
 *
 * No distance travels here, for the same reason attacks send none (stage 16):
 * the server measures it. Neither does a DV — it is read off the defender's
 * sheet.
 */
export interface CombatGrapplePayload<TGesture = unknown> {
  /** Sheet doing the grabbing; defaults to the caller's own. */
  characterId?: string;
  /** Token doing the grabbing, when the sheet has several on the scene. */
  attackerTokenId?: string;
  /** Who is being grabbed — or, for an escape, who is being wrestled free of. */
  targetTokenId: string;
  /**
   * `hold` (default) starts a Hold; `item` takes something out of the target's
   * hands (descriptive this stage); `escape` breaks a Hold the target is the
   * Attacker of — RAW lets a third party try, not only the one being held.
   */
  intent?: 'hold' | 'item' | 'escape';
  modifier?: number;
  luckSpent?: number;
  gesture?: TGesture;
}

/** The defender answers a Pochwycenie with a roll of their own („Broń się"). */
export interface CombatGrappleResistPayload<TGesture = unknown> {
  /** Chat card of the attempt being contested. */
  messageId: number;
  characterId?: string;
  /** The answer is a Check like the attempt, so Luck may ride on it (s. 74). */
  luckSpent?: number;
  gesture?: TGesture;
}

/**
 * Konfrontacja (stage 23c) — „pojedynek spojrzeń i siły woli".
 *
 * Shaped like `CombatGrapplePayload` and deliberately not folded into it: this
 * one costs no Action, needs no combat to be running and measures no distance,
 * because RAW puts it *before* the fight („dwóch ulicznych zabijaków staje
 * naprzeciw siebie przed walką").
 */
export interface CombatFacedownPayload<TGesture = unknown> {
  /** Sheet staring them down; defaults to the caller's own. */
  characterId?: string;
  /** Token doing the staring, when the sheet has several on the scene. */
  challengerTokenId?: string;
  /** Who is being stared down. */
  targetTokenId: string;
  modifier?: number;
  luckSpent?: number;
  gesture?: TGesture;
}

/** The other side answers a Konfrontacja with a roll of their own („Postaw się"). */
export interface CombatFacedownResistPayload<TGesture = unknown> {
  /** Chat card of the Konfrontacja being contested. */
  messageId: number;
  characterId?: string;
  /** The answer is a Check like the attempt, so Luck may ride on it (s. 74). */
  luckSpent?: number;
  gesture?: TGesture;
}

/**
 * What the loser of a Konfrontacja does about it (s. 194). RAW gives them the
 * choice — „Wycofać się… albo Nie wycofywać się, ale otrzymać modyfikator −2" —
 * so the VTT applies neither until somebody says which.
 */
export interface CombatFacedownConcedePayload {
  /** Chat card of the Konfrontacja being settled. */
  messageId: number;
  choice: 'withdraw' | 'stand';
}

/**
 * „Czy go znam?" (s. 193) — 1k10 against the other person's Reputation, rolled
 * on meeting them. No gesture: it is a flat die with nothing to weigh up, and
 * the answer is information, not a Check.
 */
export interface ReputationRecognisePayload {
  /** Who is doing the recognising; defaults to the caller's own sheet. */
  characterId?: string;
  /** Whom they are looking at. */
  targetTokenId: string;
}

/** Something only the Attacker of a Hold can do — no roll, just an Action. */
export interface CombatGrappleActionPayload {
  /** Participant acting; defaults to the one the caller controls. */
  combatantId?: string;
  kind: 'choke' | 'throw' | 'human-shield' | 'release';
}

/** Longest trigger description the tracker will store. */
export const COMBAT_HOLD_TRIGGER_MAX_LENGTH = 120;

/** Longest note a chat line about an action may carry. */
export const COMBAT_ACTION_NOTE_MAX_LENGTH = 120;
