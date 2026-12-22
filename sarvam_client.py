"""
Sarvam Managed Agents Python client wrapper.
Uses `sarvam-agents-client` (`sarvam_agents`) with base URL
https://chat.sarvamclaw.sarvam.ai and header X-Panja-Origin: managed_agents.
"""

import os
import sarvam_agents


BASE_URL = "https://chat.sarvamclaw.sarvam.ai"
DEFAULT_HEADERS = {"X-Panja-Origin": "managed_agents"}


class SarvamClient:
    """Thin wrapper around the Sarvam Managed Agents API."""

    def __init__(self, agent_id: str, token: str | None = None):
        self.agent_id = agent_id
        self.token = (token or os.environ.get("SARVAM_AGENTS_TOKEN") or "").strip()
        if not self.token:
            raise ValueError(
                "SARVAM_AGENTS_TOKEN is not set. "
                "Export it in your environment or add it to .env before running."
            )

        config = sarvam_agents.Configuration(host=BASE_URL)
        config.access_token = self.token
        self._api_client = sarvam_agents.ApiClient(configuration=config)
        for key, value in DEFAULT_HEADERS.items():
            self._api_client.set_default_header(key, value)

        self._responses_api = sarvam_agents.ResponsesApi(self._api_client)
        self._conversation_id: str | None = None

    def chat(self, message: str) -> str:
        """Send a message to the managed agent and return its text response."""
        body = {
            "agent_id": self.agent_id,
            "input": message,
        }
        if self._conversation_id:
            body["conversation_id"] = self._conversation_id

        response = self._api_client.call_api(
            method="POST",
            url=f"{BASE_URL}/v1/responses",
            header_params={
                "Authorization": f"Bearer {self.token}",
                "Content-Type": "application/json",
                **DEFAULT_HEADERS,
            },
            body=body,
        )
        raw = response.read().decode("utf-8", errors="replace")

        import json

        data = json.loads(raw) if raw else {}
        if isinstance(data, dict):
            if data.get("conversation_id"):
                self._conversation_id = data["conversation_id"]
            if isinstance(data.get("output_text"), str) and data["output_text"]:
                return data["output_text"]
            for item in data.get("output", []) or []:
                for part in item.get("content", []) or []:
                    if part.get("type") in ("output_text", "text") and part.get("text"):
                        return part["text"]
            if isinstance(data.get("text"), str):
                return data["text"]
        return raw


if __name__ == "__main__":
    agent_id = os.environ.get("SARVAM_AGENT_ID", "Conversatio-9bd977e8-62e5").strip()
    try:
        client = SarvamClient(agent_id=agent_id)
    except ValueError as err:
        print(f"[ERROR] {err}")
        raise SystemExit(1)

    print(f"Connected to Sarvam agent '{agent_id}'. Type 'exit' or Ctrl+C to quit.\n")
    while True:
        try:
            user_input = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nExiting.")
            break
        if not user_input or user_input.lower() in ("exit", "quit"):
            print("Goodbye!")
            break
        try:
            reply = client.chat(user_input)
            print(f"Agent: {reply}\n")
        except Exception as exc:
            print(f"[ERROR] Request failed: {exc}\n")
