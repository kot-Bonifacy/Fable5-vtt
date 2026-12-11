"""Wspólne dla testów gatewaya.

Testy nigdy nie czytają `.env`: stoją tam ścieżki prawdziwego silnika
(`GATEWAY_BASALT_BINARY`), a `Settings` z nimi uruchamia `basalt serve` na karcie
— 11.12.2026 test atrapy Basalta odpalił tak prawdziwy silnik obok działającego
gatewaya. Każdy test podaje to, czego potrzebuje, sam.
"""

from vtt_gateway.config import Settings

Settings.model_config["env_file"] = None
