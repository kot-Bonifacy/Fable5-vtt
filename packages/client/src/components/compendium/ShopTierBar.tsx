import { SHOP_TIERS, SHOP_TIER_LABELS, SHOP_TIER_NOTES } from '@vtt/shared';
import { noteAck } from '../../notices.js';
import { economyErrorText, setCatalogShopping, setShopTier } from '../../socket.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';

/**
 * The shop's opening hours (stage 25c): a dial for the GM, a sentence for
 * everybody else.
 *
 * It sits here rather than on the „Panel MG" page because this is where the GM
 * is already looking at the catalogue — and because the change goes out over
 * the socket, so a player watching the same list sees it open up mid-sentence.
 */
export function ShopTierBar({ isGm }: { isGm: boolean }) {
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const catalogShopping = useCompendiumStore((s) => s.catalogShopping);

  async function move(tier: number) {
    const ack = await setShopTier(tier);
    noteAck('exchange', ack, economyErrorText);
  }

  async function toggleCatalog() {
    const ack = await setCatalogShopping(
      catalogShopping === 'merchants' ? 'everywhere' : 'merchants',
    );
    noteAck('exchange', ack, economyErrorText);
  }

  return (
    <div className="shop-tier">
      <span className="shop-tier-label">
        Sklep: <strong>{SHOP_TIER_LABELS[shopTier]}</strong>
        <span className="shop-tier-note"> {SHOP_TIER_NOTES[shopTier]}</span>
      </span>
      {isGm ? (
        // Etap 46a: jedna dźwignia z dymkiem zamiast sekcji ustawień — tu MG
        // i tak patrzy na katalog, a gracz widzi skutek w tej samej chwili.
        <button
          type="button"
          className={`shop-tier-step shop-tier-catalog${catalogShopping === 'merchants' ? ' shop-tier-step--active' : ''}`}
          title={
            catalogShopping === 'merchants'
              ? 'Zakupy z katalogu: tylko u handlarzy. Gracze nie mają „Kup” w Kompendium. Kliknij, żeby kupowali wszędzie.'
              : 'Zakupy z katalogu: wszędzie. Kliknij, żeby gracze kupowali wyłącznie u handlarzy na mapie i w sklepach zdalnych.'
          }
          onClick={() => void toggleCatalog()}
        >
          {catalogShopping === 'merchants' ? 'Kup: u handlarzy' : 'Kup: wszędzie'}
        </button>
      ) : catalogShopping === 'merchants' ? (
        <span className="shop-tier-note" title="MG ustawił „Zakupy z katalogu: tylko u handlarzy”.">
          Kupujesz u handlarzy
        </span>
      ) : null}
      {isGm ? (
        <span className="shop-tier-steps">
          {SHOP_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              className={`shop-tier-step ${tier === shopTier ? 'shop-tier-step--active' : ''}`}
              title={`${SHOP_TIER_LABELS[tier]} — ${SHOP_TIER_NOTES[tier]}`}
              onClick={() => void move(tier)}
            >
              {tier}
            </button>
          ))}
        </span>
      ) : null}
    </div>
  );
}
