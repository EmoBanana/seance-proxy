"""Client for Séance Proxy's familiar API. Only `{callId, value}` is ever sent as an answer."""

from __future__ import annotations

from typing import Any

import httpx

TIMEOUT_SECONDS = 10.0


class ExchangeError(Exception):
    """The exchange could not be reached or answered with an error."""


class Unauthorized(ExchangeError):
    """401: the familiar token is wrong or missing."""


class NotQueued(ExchangeError):
    """404 NOT_QUEUED: the call is no longer waiting."""


class Exchange:
    def __init__(self, base_url: str, token: str, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            timeout=TIMEOUT_SECONDS,
            transport=transport,
        )

    async def close(self) -> None:
        await self._client.aclose()

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            response = await self._client.request(method, path, **kwargs)
        except httpx.HTTPError as exc:
            raise ExchangeError(f"Séance Proxy could not be reached ({type(exc).__name__}).") from None
        if response.status_code == 401:
            raise Unauthorized("Séance Proxy refused the familiar token.")
        if response.status_code == 404 and _code(response) == "NOT_QUEUED":
            raise NotQueued("The call is no longer waiting.")
        if response.status_code >= 400:
            raise ExchangeError(f"Séance Proxy answered {response.status_code}.")
        try:
            return response.json()
        except ValueError:
            raise ExchangeError("Séance Proxy sent a reply that is not JSON.") from None

    async def heartbeat(self) -> dict[str, Any]:
        return await self._request("POST", "/api/familiar/heartbeat")

    async def fetch_calls(self, jack: str) -> list[dict[str, Any]]:
        data = await self._request("GET", "/api/familiar/calls", params={"jack": jack})
        calls = data.get("calls") if isinstance(data, dict) else None
        return [c for c in calls if isinstance(c, dict)] if isinstance(calls, list) else []

    async def answer(self, call_id: str, value: str) -> dict[str, Any]:
        data = await self._request("POST", "/api/familiar/answer", json={"callId": call_id, "value": value})
        result = data.get("result") if isinstance(data, dict) else None
        return result if isinstance(result, dict) else {}

    async def pull_plugs(self) -> list[str]:
        data = await self._request("POST", "/api/familiar/pull-plugs")
        closed = data.get("closed") if isinstance(data, dict) else None
        return [str(c) for c in closed] if isinstance(closed, list) else []


def _code(response: httpx.Response) -> str | None:
    try:
        data = response.json()
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    for key in ("code", "error"):
        value = data.get(key)
        if isinstance(value, str):
            return value
        if isinstance(value, dict) and isinstance(value.get("code"), str):
            return value["code"]
    return None
