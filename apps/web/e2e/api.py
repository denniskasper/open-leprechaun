"""Serve the API for the end-to-end run, with reference rates that need no network.

Playwright starts this instead of the development server (see
playwright.config.ts). It is the real application but for one thing: the ECB
is never asked. A run would otherwise fail whenever the ECB's data API does.
"""

from collections.abc import Sequence
from datetime import date, timedelta
from decimal import Decimal

import uvicorn

from open_leprechaun.main import app
from open_leprechaun.ports.ecb import EcbReferenceRateSource
from open_leprechaun.ports.reference_rates import ReferenceRate
from open_leprechaun.settings import get_settings

RATE = Decimal("1.25")


def weekday_rates(
    self: EcbReferenceRateSource, currency: str, start: date, end: date
) -> Sequence[ReferenceRate]:
    """One invented rate for every weekday; weekends stay without one, as published."""
    days = (start + timedelta(days=offset) for offset in range((end - start).days + 1))
    return [ReferenceRate(currency, day, RATE) for day in days if day.weekday() < 5]


# On the class, because scheduled tasks build their source without FastAPI's
# dependencies, where an override would not reach them.
EcbReferenceRateSource.daily_rates = weekday_rates

if __name__ == "__main__":
    settings = get_settings()
    uvicorn.run(app, host=settings.api_host, port=settings.api_port)
