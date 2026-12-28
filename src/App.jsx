
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import "./App.css";
const API = "https://olive-ai-v44s.onrender.com";
const initialMessages = [
  {
    role: "olive",
    content: "Hello! I am OLIVE. How can I help you today?",
  },
];

function App() {
  const [screen, setScreen] = useState("voice");
  const [oliveState, setOliveState] = useState("idle");
  const [backendStatus, setBackendStatus] = useState("CONNECTING");
  const [groqConnected, setGroqConnected] = useState(false);

  const [messages, setMessages] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("olive_messages")
      ) || initialMessages;
    } catch {
      return initialMessages;
    }
  });

  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceHint, setVoiceHint] = useState(
    "Press activate to start talking with OLIVE"
  );
  const [clock, setClock] = useState(new Date());

  const messagesRef = useRef(messages);
  const recognitionRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);

  const voiceModeRef = useRef(false);
  const speakingRef = useRef(false);
  const pausedRef = useRef(false);
  const busyRef = useRef(false);
  const speechIdRef = useRef(0);
  const restartTimerRef = useRef(null);
  const sendMessageRef = useRef(null);

  // Save chat
  const saveMessages = useCallback((next) => {
    messagesRef.current = next;
    setMessages(next);

    try {
      localStorage.setItem(
        "olive_messages",
        JSON.stringify(next)
      );
    } catch {}
  }, []);

  const addOliveMessage = useCallback((content) => {
    saveMessages([
      ...messagesRef.current,
      { role: "olive", content },
    ]);
  }, [saveMessages]);

  // Backend connection
  useEffect(() => {
    let active = true;

    const checkBackend = async () => {
      try {
        const response = await fetch(`${API}/status`);
        if (!response.ok) throw new Error("Offline");

        const data = await response.json();

        if (active) {
          setBackendStatus("ONLINE");
          setGroqConnected(Boolean(data.groq));
        }
      } catch {
        if (active) {
          setBackendStatus("OFFLINE");
          setGroqConnected(false);
        }
      }
    };

    checkBackend();
    const timer = setInterval(checkBackend, 10000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Clock
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Audio cleanup
  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  // Voice recognition
  const startRecognition = useCallback(() => {
    if (
      !voiceModeRef.current ||
      pausedRef.current ||
      speakingRef.current ||
      busyRef.current
    ) return;

    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceHint("Voice recognition is not supported in this browser.");
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.start();
        return;
      } catch {}
    }

    const recognition = new SpeechRecognition();

    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setOliveState("listening");
      setVoiceHint("OLIVE is listening...");
    };

    recognition.onresult = (event) => {
      const transcript =
        event.results[event.results.length - 1][0].transcript.trim();

      if (transcript && sendMessageRef.current) {
        setVoiceHint(`You said: ${transcript}`);
        sendMessageRef.current(transcript);
      }
    };

    recognition.onerror = (event) => {
      console.warn("Recognition error:", event.error);

      if (event.error === "not-allowed") {
        setVoiceHint("Please allow microphone access.");
        voiceModeRef.current = false;
        setVoiceMode(false);
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;

      if (voiceModeRef.current && !pausedRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(
          startRecognition,
          900
        );
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch (error) {
      console.warn(error);
    }
  }, []);

  // Piper voice
  const speak = useCallback(async (text) => {
    if (!text) return;

    clearTimeout(restartTimerRef.current);

    const id = ++speechIdRef.current;

    pausedRef.current = true;
    speakingRef.current = true;

    recognitionRef.current?.stop();
    stopAudio();

    setOliveState("thinking");

    const finish = () => {
      if (id !== speechIdRef.current) return;

      speakingRef.current = false;
      audioRef.current = null;

      if (voiceModeRef.current) {
        setOliveState("listening");
        pausedRef.current = false;

        restartTimerRef.current = setTimeout(
          startRecognition,
          900
        );
      } else {
        pausedRef.current = false;
        setOliveState("idle");
      }
    };

    try {
      const response = await fetch(`${API}/speak`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: text }),
      });

      if (!response.ok) throw new Error("Voice server error");

      const blob = await response.blob();

      if (id !== speechIdRef.current) return;

      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;

      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onplay = () => {
        if (id === speechIdRef.current) {
          setOliveState("speaking");
        }
      };

      audio.onended = () => {
        stopAudio();
        finish();
      };

      audio.onerror = () => {
        stopAudio();
        finish();
        setVoiceHint("Voice playback failed.");
      };

      await audio.play();
    } catch (error) {
      console.error("Piper error:", error);
      stopAudio();
      finish();
      setVoiceHint("Voice connection failed. Check the backend.");
    }
  }, [startRecognition, stopAudio]);

  // Stop voice
  const stopVoice = useCallback(() => {
    voiceModeRef.current = false;
    setVoiceMode(false);

    speechIdRef.current++;
    speakingRef.current = false;
    pausedRef.current = true;

    clearTimeout(restartTimerRef.current);

    recognitionRef.current?.stop();
    recognitionRef.current = null;

    stopAudio();

    setOliveState("idle");
    setVoiceHint("OLIVE is sleeping.");

    pausedRef.current = false;
  }, [stopAudio]);

  // Activate voice
  const startVoice = useCallback(async () => {
    if (voiceModeRef.current) {
      stopVoice();
      return;
    }

    voiceModeRef.current = true;
    setVoiceMode(true);
    setVoiceHint("OLIVE is waking up...");

    pausedRef.current = true;

    await speak("OLIVE is awake. What can I do for you?");
  }, [speak, stopVoice]);

  // Chat
  const sendMessage = useCallback(async (overrideText) => {
    const text = (overrideText ?? message).trim();

    if (!text || busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setMessage("");

    saveMessages([
      ...messagesRef.current,
      { role: "user", content: text },
    ]);

    setOliveState("thinking");
    setVoiceHint("OLIVE is thinking...");

    try {
      const response = await fetch(`${API}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: text }),
      });

      if (!response.ok) throw new Error("Chat server error");

      const data = await response.json();
      const reply =
        data.reply || data.response || "I couldn't generate a response.";

      addOliveMessage(reply);

      if (voiceModeRef.current) {
        await speak(reply);
      } else {
        setOliveState("idle");
      }
    } catch (error) {
      console.error("Chat error:", error);

      const reply =
        "I'm having trouble connecting to my AI brain. Please check the backend.";

      addOliveMessage(reply);

      if (voiceModeRef.current) {
        await speak(reply);
      } else {
        setOliveState("idle");
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [message, saveMessages, addOliveMessage, speak]);

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const openWebsite = (url, name) => {
    window.open(url, "_blank", "noopener,noreferrer");

    const reply = `Opening ${name}.`;
    addOliveMessage(reply);

    if (voiceModeRef.current) speak(reply);
  };

  const clearConversation = () => saveMessages([]);

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="olive-app">

      {/* HEADER */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <span className="brand-leaf">O</span>
          </div>

          <div className="brand-divider" />

          <div>
            <div className="brand-name">OLIVE</div>
            <div className="brand-subtitle">
              PERSONAL AI SYSTEM
            </div>
          </div>
        </div>

        <nav className="screen-switch">
          <button
            className={screen === "voice" ? "active" : ""}
            onClick={() => setScreen("voice")}
          >
            <span className="nav-icon">◉</span>
            VOICE
          </button>

          <button
            className={screen === "chat" ? "active" : ""}
            onClick={() => setScreen("chat")}
          >
            <span className="nav-icon">▤</span>
            CHAT
          </button>
        </nav>

        <div className="top-status">
          <span className={`status-light ${
            backendStatus === "ONLINE" ? "online" : ""
          }`} />

          <span>{backendStatus}</span>

          <span className="status-divider" />

          <span className="groq-status">
            GROQ {groqConnected ? "CONNECTED" : "OFFLINE"}
          </span>
        </div>
      </header>

      {/* VOICE SCREEN */}
      {screen === "voice" && (
        <main className="voice-screen">

          <div className="side-curve side-curve-left" />
          <div className="side-curve side-curve-right" />

          <div className="voice-message">
            <h1>
              YOUR PERSONAL <span>AI</span>
            </h1>
            <p>{voiceHint}</p>
            <div className="wake-caption">
              {voiceMode ? "VOICE MODE ACTIVE" : "READY WHEN YOU ARE"}
            </div>
          </div>

          <div className={`orb-area ${oliveState}`}>
            <div className="orb-halo" />

            <div className="orb-orbit orbit-outer" />
            <div className="orb-orbit orbit-inner" />

            <div className="energy-orb">
              <div className="orb-shine" />

              <div className="orb-swirl swirl-one" />
              <div className="orb-swirl swirl-two" />
              <div className="orb-swirl swirl-three" />

              <div className="orb-center">
                <div className="orb-wave">
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                    <span key={i} style={{ "--i": i }} />
                  ))}
                </div>
              </div>
            </div>

            <div className="sound-line sound-line-left">
              {Array.from({ length: 13 }, (_, i) => (
                <span key={i} style={{ "--i": i }} />
              ))}
            </div>

            <div className="sound-line sound-line-right">
              {Array.from({ length: 13 }, (_, i) => (
                <span key={i} style={{ "--i": i }} />
              ))}
            </div>
          </div>

          <div className="voice-message">
            <h1>
              OLIVE <span>INTELLIGENCE</span>
            </h1>
            <p>
              {oliveState === "listening"
                ? "Listening for your command"
                : oliveState === "speaking"
                ? "OLIVE is speaking"
                : oliveState === "thinking"
                ? "Processing your request"
                : "An intelligent assistant, always ready."}
            </p>
          </div>

          <div className="voice-controls">
            <button
              className="control-item"
              onClick={startVoice}
            >
              <span className="control-icon">
                {voiceMode ? "Ⅱ" : "▶"}
              </span>

              <span>
                {voiceMode ? "DEACTIVATE" : "ACTIVATE"}
                <br />
                VOICE
              </span>
            </button>

            <div className="control-divider" />

            <div className="control-item mode-indicator">
              <span className="mini-wave">
                {[1, 2, 3, 4].map((n) => (
                  <i key={n} />
                ))}
              </span>

              <span>
                AI ENGINE
                <br />
                {groqConnected ? "CONNECTED" : "OFFLINE"}
              </span>
            </div>

            <div className="control-divider" />

            <button
              className="control-item"
              onClick={stopVoice}
            >
              <span className="stop-icon">■</span>
              <span>
                STOP
                <br />
                VOICE
              </span>
            </button>
          </div>

          <div className="left-tagline">
            THINK. SPEAK.
            <br />
            EXPERIENCE.
            <span />
          </div>

          <div className="clock-display">
            <strong>
              {clock.toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: true,
              })}
            </strong>

            <span>
              {clock.toLocaleDateString("en-IN", {
                weekday: "long",
                day: "2-digit",
                month: "long",
              }).toUpperCase()}
            </span>
          </div>
        </main>
      )}

      {/* CHAT SCREEN */}
      {screen === "chat" && (
        <main className="chat-screen">

          <div className="chat-heading">
            <div>
              <span className="chat-eyebrow">
                OLIVE INTELLIGENCE
              </span>

              <h1>Conversation</h1>

              <p>
                Talk to your personal AI assistant.
              </p>
            </div>

            <button
              className="clear-button"
              onClick={clearConversation}
            >
              CLEAR CHAT
            </button>
          </div>

          <div className="chat-body">
            {messages.length === 0 ? (
              <div className="chat-empty">
                <div className="small-orb">O</div>
                <h2>How can I help you?</h2>
                <p>Start a new conversation with OLIVE.</p>
              </div>
            ) : (
              messages.map((item, index) => (
                <div
                  key={`${index}-${item.role}`}
                  className={`chat-bubble ${
                    item.role === "user"
                      ? "user-bubble"
                      : "olive-bubble"
                  }`}
                >
                  <span>
                    {item.role === "user" ? "YOU" : "OLIVE"}
                  </span>

                  <p>{item.content}</p>
                </div>
              ))
            )}

            {busy && (
              <div className="chat-bubble olive-bubble typing">
                <span>OLIVE</span>
                <p>Thinking <span>.</span><span>.</span><span>.</span></p>
              </div>
            )}
          </div>

          <div className="chat-composer">
            <input
              type="text"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message OLIVE..."
              disabled={busy}
            />

            <button
              onClick={() => sendMessage()}
              disabled={busy || !message.trim()}
              aria-label="Send message"
            >
              ➤
            </button>
          </div>

          <div className="chat-bottom-status">
            <span>
              {groqConnected ? "AI BRAIN CONNECTED" : "AI BRAIN OFFLINE"}
            </span>
            <span>OLIVE AI SYSTEM</span>
          </div>
        </main>
      )}

    </div>
  );
}

export default App;
