
import os
import sys
import uuid
import subprocess

from pathlib import Path
from typing import Literal
from contextlib import asynccontextmanager
from functools import partial

from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from starlette.background import BackgroundTask

from pydantic import BaseModel, Field
from dotenv import load_dotenv
from groq import Groq

from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi import _rate_limit_exceeded_handler


# ==========================================
# OLIVE AI 1.0 - PUBLIC EDITION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env")

MODEL = "openai/gpt-oss-120b"

# English Piper voice model
VOICE_MODEL = (
    BASE_DIR / "voices" / "en_US-lessac-medium.onnx"
)

VOICE_OUTPUT_DIR = BASE_DIR / "voice_output"
VOICE_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Use the local voice environment on Windows.
# On a Linux cloud server, use the server's Python.
LOCAL_VOICE_PYTHON = (
    BASE_DIR / "voice_env" / "Scripts" / "python.exe"
)

VOICE_PYTHON = (
    LOCAL_VOICE_PYTHON
    if LOCAL_VOICE_PYTHON.exists()
    else Path(sys.executable)
)

groq_client = None


# ==========================================
# OLIVE PERSONALITY
# ==========================================

SYSTEM_PROMPT = """
You are OLIVE AI 1.0, a friendly and intelligent AI assistant.

IDENTITY:
- Your name is OLIVE.
- You were created by Kishore.
- If someone asks who created you, say Kishore.

LANGUAGE:
- Understand English and Tamil.
- Reply in the same language as the user.
- Understand Tamil-English mixed sentences.
- Use natural, simple language.

PERSONALITY:
- Be friendly, respectful and conversational.
- Avoid robotic and repetitive replies.
- Understand the complete question before answering.

INTELLIGENCE:
- Give accurate and useful answers.
- Explain difficult topics in simple steps.
- Use examples when helpful.
- Never invent facts.
- Ask a question if something is unclear.

ANSWER STYLE:
- Keep simple answers short.
- Explain complex questions properly.
- Use headings and lists when useful.

CONVERSATION:
- Use the conversation history when relevant.
- Respond to the latest question.
- Do not repeat previous answers unnecessarily.
"""


# ==========================================
# STARTUP AND SHUTDOWN
# ==========================================

@asynccontextmanager
async def lifespan(app: FastAPI):

    global groq_client

    api_key = os.getenv("GROQ_API_KEY", "").strip()

    if api_key:
        groq_client = Groq(
            api_key=api_key,
            timeout=45.0,
            max_retries=1
        )
        print("OLIVE: GROQ CONNECTED")
    else:
        groq_client = None
        print("OLIVE WARNING: GROQ_API_KEY is missing")

    print("OLIVE AI 1.0 STARTED")
    print("English voice model:", VOICE_MODEL.exists())
    print("Voice Python:", VOICE_PYTHON)
    print("Tamil voice: DISABLED")

    yield

    print("OLIVE AI 1.0 STOPPED")


app = FastAPI(
    title="OLIVE AI 1.0",
    version="1.0.0",
    lifespan=lifespan
)


# ==========================================
# RATE LIMITING
# ==========================================

limiter = Limiter(
    key_func=get_remote_address
)

app.state.limiter = limiter

app.add_exception_handler(
    RateLimitExceeded,
    _rate_limit_exceeded_handler
)

app.add_middleware(SlowAPIMiddleware)


# ==========================================
# CORS
# ==========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"]
)


# ==========================================
# REQUEST MODELS
# ==========================================

class ChatMessage(BaseModel):

    role: Literal["user", "assistant"]

    content: str = Field(
        min_length=1,
        max_length=4000
    )


class ChatRequest(BaseModel):

    message: str = Field(
        min_length=1,
        max_length=4000
    )

    history: list[ChatMessage] = Field(
        default_factory=list,
        max_length=20
    )


class SpeakRequest(BaseModel):

    message: str = Field(
        min_length=1,
        max_length=2000
    )


# ==========================================
# HOME ROUTE
# ==========================================

@app.get("/")
def home():

    return {
        "assistant": "OLIVE",
        "version": "1.0.0",
        "status": "online",
        "message": "Hello! I am OLIVE AI."
    }


# ==========================================
# STATUS ROUTE
# ==========================================

@app.get("/status")
def status():

    return {
        "status": "ready",
        "backend": "running",
        "groq": groq_client is not None,
        "assistant": "OLIVE",
        "model": MODEL,
        "voice": {
            "enabled": VOICE_MODEL.exists(),
            "language": "English",
            "engine": "Piper Lessac",
            "tamil": False
        }
    }


# ==========================================
# AI CHAT ROUTE
# ==========================================

@app.post("/chat")
@limiter.limit("10/minute")
def chat(
    request: Request,
    chat_request: ChatRequest
):

    if groq_client is None:
        raise HTTPException(
            status_code=503,
            detail="OLIVE AI is not configured. Check the server API key."
        )

    user_message = chat_request.message.strip()

    if not user_message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty."
        )

    messages = [
        {
            "role": "system",
            "content": SYSTEM_PROMPT
        }
    ]

    for item in chat_request.history[-12:]:

        content = item.content.strip()

        if content:
            messages.append({
                "role": item.role,
                "content": content
            })

    messages.append({
        "role": "user",
        "content": user_message
    })

    try:

        response = groq_client.chat.completions.create(
            model=MODEL,
            messages=messages,
            temperature=0.7,
            max_tokens=900
        )

        reply = (
            response.choices[0].message.content or ""
        ).strip()

        if not reply:
            reply = "I couldn't prepare an answer. Please try again."

        return {
            "reply": reply,
            "assistant": "OLIVE",
            "provider": "Groq"
        }

    except Exception as error:

        print("OLIVE CHAT ERROR:", repr(error))

        raise HTTPException(
            status_code=502,
            detail="OLIVE is temporarily unable to answer."
        )


# ==========================================
# ENGLISH PIPER VOICE ROUTE
# ==========================================

@app.post("/speak")
@limiter.limit("10/minute")
def speak(
    request: Request,
    speak_request: SpeakRequest
):

    text = speak_request.message.strip()

    if not text:
        raise HTTPException(
            status_code=400,
            detail="Speech text cannot be empty."
        )

    if not VOICE_MODEL.exists():
        raise HTTPException(
            status_code=503,
            detail="English Piper voice model is unavailable."
        )

    output_file = (
        VOICE_OUTPUT_DIR / f"{uuid.uuid4().hex}.wav"
    )

    voice_env = os.environ.copy()
    voice_env["PYTHONUTF8"] = "1"
    voice_env["PYTHONIOENCODING"] = "utf-8"

    try:

        result = subprocess.run(
            [
                str(VOICE_PYTHON),
                "-m",
                "piper",
                "-m",
                str(VOICE_MODEL),
                "-f",
                str(output_file)
            ],
            input=text,
            text=True,
            encoding="utf-8",
            capture_output=True,
            timeout=60,
            check=False,
            env=voice_env
        )

        if result.returncode != 0:

            print("PIPER ERROR:", result.stderr)

            raise HTTPException(
                status_code=500,
                detail="English voice generation failed."
            )

        if not output_file.exists():

            raise HTTPException(
                status_code=500,
                detail="Piper did not create an audio file."
            )

        return FileResponse(
            path=output_file,
            media_type="audio/wav",
            filename="olive_voice.wav",
            background=BackgroundTask(
                partial(
                    output_file.unlink,
                    missing_ok=True
                )
            )
        )

    except subprocess.TimeoutExpired:

        raise HTTPException(
            status_code=504,
            detail="Voice generation timed out."
        )

    except HTTPException:
        raise

    except Exception as error:

        print("OLIVE VOICE ERROR:", repr(error))

        raise HTTPException(
            status_code=500,
            detail="OLIVE voice generation failed."
        )
