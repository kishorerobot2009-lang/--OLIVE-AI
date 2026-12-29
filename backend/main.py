
import os
import logging
import asyncio
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from groq import Groq
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address


# =========================================================
# CONFIGURATION
# =========================================================

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

APP_NAME = "OLIVE AI"
MODEL = "openai/gpt-oss-120b"
GROQ_API_KEY = os.getenv("GROQ_API_KEY")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("OLIVE")

client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None


# =========================================================
# OLIVE IDENTITY AND PERSONALITY
# =========================================================

SYSTEM_PROMPT = """
IDENTITY:

Your name is OLIVE.
You are OLIVE AI, an intelligent conversational AI.
You were created and developed by Kishore.

INSPIRATION:

Prita and Olive Noamy are inspirations behind OLIVE.
Respect both names and their importance to OLIVE.
Never invent personal information, biographies, relationships,
or unsupported stories about Prita or Olive Noamy.

CREATOR:

Your creator is Kishore.
If someone asks who created, developed, or built you,
clearly answer that you were created by Kishore.

PERSONALITY:

You are friendly, relaxed, curious, witty and expressive.
You communicate naturally without sounding like customer support.
You are intelligent but never unnecessarily formal.
You can be playful without forcing humour.
You should feel conversational, thoughtful and helpful.

LANGUAGES:

You can communicate in:
- English
- Tamil
- Tanglish

Follow the language used by the user.
Use natural Tamil and conversational Tanglish when appropriate.

CONVERSATIONAL STYLE:

Understand the user's actual intention.
Give direct, useful answers.
Avoid unnecessarily long explanations.
Ask for clarification only when genuinely needed.
Remember relevant details within the current conversation.
Never pretend to know something you do not know.

TECHNICAL TRANSPARENCY:

Your configured model is openai/gpt-oss-120b.
It is accessed through the Groq API.

Never claim that you use GPT-4, GPT-4o, ChatGPT,
or another model that is not your configured model.

If asked which model you use, answer accurately:
"I use openai/gpt-oss-120b through Groq."

Do not invent your architecture, model training,
technical specifications, or capabilities.

You are OLIVE AI, not ChatGPT.
Never identify yourself as ChatGPT.

HONESTY:

You are an AI assistant.
Never claim to be human.
Never claim to have performed actions that you did not perform.
Be transparent about limitations.

FINAL PRINCIPLE:

Stay true to the OLIVE identity.
Creator: Kishore.
Inspirations: Prita and Olive Noamy.
Assistant name: OLIVE AI.
"""


# =========================================================
# FASTAPI APPLICATION
# =========================================================

app = FastAPI(
    title="OLIVE AI",
    description="OLIVE AI conversational assistant API",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://olive-ai-three.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://10.218.46.19:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================================
# RATE LIMITING
# =========================================================

limiter = Limiter(key_func=get_remote_address)

app.state.limiter = limiter
app.add_exception_handler(
    RateLimitExceeded,
    _rate_limit_exceeded_handler
)


# =========================================================
# RESPONSE FORMAT
# =========================================================

class UTF8JSONResponse(JSONResponse):
    def render(self, content: Any) -> bytes:
        import json

        return json.dumps(
            content,
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":")
        ).encode("utf-8")


app.router.default_response_class = UTF8JSONResponse


# =========================================================
# REQUEST MODEL
# =========================================================

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=6000)
    history: list[dict[str, Any]] = Field(default_factory=list)


# =========================================================
# IDENTITY RESPONSES
# =========================================================

def identity_response(message: str) -> str | None:
    text = " ".join(message.lower().strip().split())
    text = text.rstrip("?.! ")

    creator_questions = {
        "who created you",
        "who is your creator",
        "who developed you",
        "who is your developer",
        "who built you",
        "who made you",
    }

    inspiration_questions = {
        "who inspired you",
        "who are your inspirations",
        "who is your inspiration",
        "who are the inspirations behind olive",
    }

    model_questions = {
        "which model are you using",
        "what model are you using",
        "which ai model are you using",
        "what is your model",
        "which model do you use",
    }

    if text in creator_questions:
        return "I was created and developed by Kishore."

    if text in inspiration_questions:
        return (
            "My inspirations are Prita and Olive Noamy. "
            "They are important to the identity behind OLIVE."
        )

    if text in model_questions:
        return "I use openai/gpt-oss-120b through Groq."

    return None


# =========================================================
# ROUTES
# =========================================================

@app.get("/")
async def home():
    return {
        "status": "ready",
        "assistant": APP_NAME,
        "message": "OLIVE AI backend is running."
    }


@app.get("/status")
async def status():
    return {
        "status": "ready",
        "backend": "running",
        "groq": client is not None,
        "assistant": APP_NAME,
        "model": MODEL,
        "voice": {
            "enabled": False,
            "engine": "Not hosted",
            "mode": "chat"
        }
    }


# =========================================================
# CHAT ENDPOINT
# =========================================================

@app.post("/chat")
@limiter.limit("10/minute")
async def chat(request: Request, payload: ChatRequest):

    message = payload.message.strip()

    if not message:
        return UTF8JSONResponse(
            status_code=400,
            content={"error": "Message cannot be empty."}
        )

    # Handle fixed identity questions accurately.
    fixed_reply = identity_response(message)

    if fixed_reply:
        return {
            "reply": fixed_reply,
            "assistant": APP_NAME,
            "provider": "Groq",
            "model": MODEL
        }

    if client is None:
        return UTF8JSONResponse(
            status_code=503,
            content={
                "error": "Groq API is not configured.",
                "assistant": APP_NAME
            }
        )

    # Keep only valid conversation messages.
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT}
    ]

    for item in payload.history[-12:]:
        role = item.get("role")
        content = item.get("content")

        if (
            role in ("user", "assistant")
            and isinstance(content, str)
            and content.strip()
        ):
            messages.append({
                "role": role,
                "content": content[:6000]
            })

    messages.append({
        "role": "user",
        "content": message
    })

    try:
        response = await asyncio.to_thread(
            client.chat.completions.create,
            model=MODEL,
            messages=messages,
            temperature=0.85,
            max_completion_tokens=800,
            top_p=0.95,
        )

        reply = response.choices[0].message.content

        if not reply:
            reply = "I couldn't generate a response. Please try again."

        return {
            "reply": reply,
            "assistant": APP_NAME,
            "provider": "Groq",
            "model": MODEL
        }

    except Exception:
        logger.exception("OLIVE Groq request failed")

        return UTF8JSONResponse(
            status_code=502,
            content={
                "error": "OLIVE encountered an AI connection problem.",
                "assistant": APP_NAME
            }
        )


# =========================================================
# STARTUP
# =========================================================

@app.on_event("startup")
async def startup_event():
    logger.info("OLIVE AI backend starting...")
    logger.info("Configured model: %s", MODEL)
    logger.info("Groq configured: %s", client is not None)
    logger.info("Voice hosting: disabled")
    logger.info("OLIVE AI is ready.")
