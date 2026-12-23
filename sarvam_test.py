import os
from dotenv import load_dotenv
from sarvamai import SarvamAI

load_dotenv(os.path.join(os.path.dirname(__file__), "python-service", ".env"))
load_dotenv()

api_key = os.environ.get("SARVAM_API_KEY", "").strip()
if not api_key:
    raise SystemExit("SARVAM_API_KEY is not set. Paste your sk_... key into .env first.")

client = SarvamAI(api_subscription_key=api_key)
response = client.chat.completions(
    model="sarvam-105b-conversations",
    messages=[{"role": "user", "content": "Say hello in Kannada in one short sentence."}],
)
print(response.choices[0].message.content)
