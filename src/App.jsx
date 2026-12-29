import { useEffect, useRef, useState } from "react";
import "./App.css";

const API =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8010";

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

function App() {
  const [mode, setMode] = useState("voice");
  const [language, setLanguage] = useState("en-IN");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [backend, setBackend] = useState("CONNECTING");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const transcriptRef = useRef("");
  const messagesRef = useRef([]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Backend health check
  useEffect(() => {
    let active = true;

    async function checkBackend() {
      try {
        const response = await fetch(`${API}/status`);
        if (!response.ok) throw new Error();

        const data = await response.json();

        if (active) {
          setBackend(data.status === "ready" ? "ONLINE" : "OFFLINE");
        }
      } catch {
        if (active) setBackend("OFFLINE");
      }
    }

    checkBackend();
    const interval = setInterval(checkBackend, 15000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Stop browser speech when leaving the page
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  function speakReply(text) {
    if (!("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    const isTamil = /[\u0B80-\u0BFF]/.test(text);

    utterance.lang = isTamil ? "ta-IN" : "en-IN";

    const voices = window.speechSynthesis.getVoices();

    const voice = voices.find(item =>
      item.lang.toLowerCase().startsWith(isTamil ? "ta" : "en")
    );

    if (voice) utterance.voice = voice;

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    window.speechSynthesis.speak(utterance);
  }

  async function sendMessage(text, speak = false) {
    const message = text.trim();

    if (!message || loading) return;

    const history = messagesRef.current.map(({ role, content }) => ({
      role,
      content
    }));

    const updatedMessages = [
      ...messagesRef.current,
      { role: "user", content: message }
    ];

    messagesRef.current = updatedMessages;
    setMessages(updatedMessages);
    setInput("");
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message,
          history
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to get a response.");
      }

      if (typeof data.reply !== "string") {
        throw new Error("Invalid assistant response.");
      }

      const finalMessages = [
        ...updatedMessages,
        { role: "assistant", content: data.reply }
      ];

      messagesRef.current = finalMessages;
      setMessages(finalMessages);

      if (speak) speakReply(data.reply);
    } catch (err) {
      const finalMessages = [
        ...updatedMessages,
        {
          role: "assistant",
          content: `Connection problem: ${err.message}`
        }
      ];

      messagesRef.current = finalMessages;
      setMessages(finalMessages);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function startListening() {
    if (!SpeechRecognition) {
      setError("Speech recognition is not supported in this browser. Try Chrome.");
      return;
    }

    if (listening || loading) return;

    window.speechSynthesis?.cancel();
    setSpeaking(false);
    setError("");
    transcriptRef.current = "";

    const recognition = new SpeechRecognition();

    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
    };

    recognition.onresult = event => {
      let transcript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript;
        }
      }

      if (transcript) {
        transcriptRef.current += ` ${transcript}`;
      }
    };

    recognition.onerror = event => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        setError(`Microphone: ${event.error}`);
      }
    };

    recognition.onend = () => {
      setListening(false);

      const spokenText = transcriptRef.current.trim();

      if (spokenText) {
        sendMessage(spokenText, true);
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      setListening(false);
      setError("Could not start the microphone. Please try again.");
    }
  }

  function stopListening() {
    recognitionRef.current?.stop();
  }

  function stopSpeaking() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }

  function newChat() {
    if (loading) return;

    stopListening();
    stopSpeaking();

    messagesRef.current = [];
    setMessages([]);
    setInput("");
    setError("");
  }

  function handleSubmit(event) {
    event.preventDefault();
    sendMessage(input);
  }

  return (
    <main className={`olive-app ${listening ? "is-listening" : ""} ${speaking ? "is-speaking" : ""}`}>

      <div className="ambient-glow" aria-hidden="true" />

      {/* HEADER */}
      <header className="topbar">
        <a className="brand" href="#" onClick={event => {
          event.preventDefault();
          newChat();
        }}>
          <div className="brand-mark">O</div>
          <div className="brand-copy">
            <div className="brand-name">OLIVE</div>
            <div className="brand-version">PERSONAL AI SYSTEM</div>
          </div>
        </a>

        <nav className="mode-switch" aria-label="Interface mode">
          <button
            className={mode === "voice" ? "active" : ""}
            onClick={() => setMode("voice")}
          >
            ◉ &nbsp; VOICE
          </button>

          <button
            className={mode === "chat" ? "active" : ""}
            onClick={() => setMode("chat")}
          >
            ▤ &nbsp; CHAT
          </button>
        </nav>

        <div className="top-actions">
          <div className="connection">
            <span className={`status-dot ${backend.toLowerCase()}`} />
            {backend}
          </div>
          <span className="connection-divider" />
          <span className="groq-status">
            GROQ {backend === "ONLINE" ? "CONNECTED" : "WAITING"}
          </span>
        </div>
      </header>

      {/* MAIN */}
      <section className="main-content">

        <div className="hero">
          <h1>
            YOUR PERSONAL <span>AI</span>
          </h1>

          <p>
            {mode === "voice"
              ? "Press activate to start talking with OLIVE"
              : "Start a conversation with OLIVE"}
          </p>
        </div>

        {/* VOICE INTERFACE */}
        {mode === "voice" && (
          <section className="voice-interface">

            <div className="voice-state">
              {listening
                ? "LISTENING TO YOU"
                : speaking
                  ? "OLIVE IS SPEAKING"
                  : loading
                    ? "OLIVE IS THINKING"
                    : "READY WHEN YOU ARE"}
            </div>

            <div className="visualizer">

              <div className="sound-bars left-bars" aria-hidden="true">
                {Array.from({ length: 12 }, (_, i) => (
                  <span key={i} style={{ "--i": i }} />
                ))}
              </div>

              <button
                className="intelligence-core"
                onClick={listening ? stopListening : startListening}
                disabled={loading || speaking}
                aria-label={listening ? "Stop listening" : "Activate OLIVE voice"}
              >
                <span className="core-shine" />
                <span className="core-wave">
                  {Array.from({ length: 7 }, (_, i) => (
                    <i key={i} style={{ "--i": i }} />
                  ))}
                </span>
              </button>

              <div className="sound-bars right-bars" aria-hidden="true">
                {Array.from({ length: 12 }, (_, i) => (
                  <span key={i} style={{ "--i": i }} />
                ))}
              </div>

            </div>

            <div className="voice-title">
              OLIVE <span>INTELLIGENCE</span>
            </div>

            <p className="voice-description">
              An intelligent assistant, always ready.
            </p>

            <div className="voice-controls">
              <label htmlFor="voice-language">SPEECH LANGUAGE</label>
              <select
                id="voice-language"
                value={language}
                onChange={event => setLanguage(event.target.value)}
                disabled={listening}
              >
                <option value="en-IN">English</option>
                <option value="ta-IN">தமிழ்</option>
              </select>

              {speaking && (
                <button className="stop-voice" onClick={stopSpeaking}>
                  STOP SPEAKING
                </button>
              )}
            </div>

            <button
              className={`activate-button ${listening ? "active" : ""}`}
              onClick={listening ? stopListening : startListening}
              disabled={loading || speaking}
            >
              {listening ? "STOP LISTENING" : "ACTIVATE OLIVE"}
            </button>

            {error && <p className="voice-error">{error}</p>}

          </section>
        )}

        {/* CHAT INTERFACE */}
        {mode === "chat" && (
          <section className="chat-interface">

            <div className="chat-messages">
              {messages.length === 0 && (
                <div className="empty-chat">
                  <span>OLIVE INTELLIGENCE</span>
                  <p>Your conversation starts here.</p>
                </div>
              )}

              {messages.map((message, index) => (
                <article className={`message ${message.role}`} key={index}>
                  <div className="message-label">
                    {message.role === "user" ? "YOU" : "OLIVE"}
                  </div>
                  <div className="message-text">{message.content}</div>
                  {message.role === "assistant" && (
                    <button
                      className="speak-message"
                      onClick={() => speakReply(message.content)}
                      aria-label="Speak this reply"
                    >
                      ◖)) SPEAK
                    </button>
                  )}
                </article>
              ))}

              {loading && (
                <div className="thinking-label">OLIVE IS THINKING...</div>
              )}

              <div ref={bottomRef} />
            </div>

            <form className="composer" onSubmit={handleSubmit}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={event => setInput(event.target.value)}
                onKeyDown={event => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    handleSubmit(event);
                  }
                }}
                placeholder="Message OLIVE..."
                rows={1}
                disabled={loading}
              />

              <button type="submit" disabled={!input.trim() || loading}>
                ↗
              </button>
            </form>

            {error && <p className="voice-error">{error}</p>}
          </section>
        )}

      </section>

      <footer className="footer">
        <span>OLIVE AI © 2026</span>
        <span>BUILT WITH CURIOSITY ✦</span>
        <span>PERSONAL AI SYSTEM</span>
      </footer>

    </main>
  );
}

export default App;