
import { useEffect, useRef, useState } from "react";
import "./App.css";

const API =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8001";

const suggestions = [
  "What makes you different?",
  "Help me build something amazing",
  "Tell me something fascinating",
  "Let's talk about technology"
];

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [backend, setBackend] = useState("CONNECTING");

  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  // Check the existing backend status endpoint.
  useEffect(() => {
    let active = true;

    async function checkBackend() {
      try {
        const response = await fetch(`${API}/status`);

        if (!response.ok) {
          throw new Error("Backend unavailable");
        }

        const data = await response.json();

        if (active) {
          setBackend(data.status === "ready" ? "ONLINE" : "OFFLINE");
        }
      } catch {
        if (active) {
          setBackend("OFFLINE");
        }
      }
    }

    checkBackend();

    const interval = setInterval(checkBackend, 15000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  // Keep the latest conversation message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end"
    });
  }, [messages, loading]);

  // Send a message to the existing /chat endpoint.
  async function sendMessage(text = input) {
    const message = text.trim();

    if (!message || loading) return;

    const previousMessages = messages.map(({ role, content }) => ({
      role,
      content
    }));

    setMessages(previous => [
      ...previous,
      { role: "user", content: message }
    ]);

    setInput("");
    setLoading(true);

    try {
      const response = await fetch(`${API}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message,
          history: previousMessages
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to get a response."
        );
      }

      if (typeof data.reply !== "string") {
        throw new Error("The assistant returned an invalid response.");
      }

      setMessages(previous => [
        ...previous,
        { role: "assistant", content: data.reply }
      ]);
    } catch (error) {
      setMessages(previous => [
        ...previous,
        {
          role: "assistant",
          content: `Connection problem: ${error.message}`
        }
      ]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    sendMessage();
  }

  function newChat() {
    if (loading) return;

    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  }

  return (
    <main className="olive-app">

      {/* CINEMATIC BACKGROUND */}

      <div className="scene" aria-hidden="true">
        <div className="scene-ceiling" />

        <div className="scene-wall wall-left" />
        <div className="scene-wall wall-right" />

        <div className="scene-floor" />

        <div className="light-strip strip-one" />
        <div className="light-strip strip-two" />
        <div className="light-strip strip-three" />
      </div>

      <div className="ambient-glow" aria-hidden="true" />

      {/* HEADER */}

      <header className="topbar">

        <a
          className="brand"
          href="#"
          aria-label="OLIVE AI home"
          onClick={event => {
            event.preventDefault();
            newChat();
          }}
        >
          <div className="brand-mark">
            O
          </div>

          <div className="brand-copy">
            <div className="brand-name">
              OLIVE<span> AI</span>
            </div>

            <div className="brand-version">
              INTELLIGENCE SYSTEM / 01
            </div>
          </div>
        </a>

        <div className="top-actions">

          <div className="connection">
            <span className={`status-dot ${backend.toLowerCase()}`} />

            <span>
              {backend === "ONLINE" ? "SYSTEM ONLINE" : backend}
            </span>
          </div>

          <button
            className="new-chat"
            onClick={newChat}
            disabled={loading}
          >
            <span>＋</span>
            NEW CHAT
          </button>

        </div>
      </header>

      {/* MAIN INTERFACE */}

      <section className="main-content">

        {/* HERO */}

        <section className={`hero ${messages.length ? "compact" : ""}`}>

          <div className="hero-overline">
            <span className="overline-line" />
            A DIFFERENT KIND OF INTELLIGENCE
            <span className="overline-line" />
          </div>

          <h1>
            THINK BEYOND<span>.</span>
          </h1>

          <p className="hero-description">
            A new perspective begins with a conversation.
          </p>

          <div className="hero-status">
            <span className="status-pulse" />
            {loading ? "OLIVE IS THINKING" : "OLIVE IS READY"}
          </div>

        </section>

        {/* CONVERSATION */}

        <section className="conversation">

          {messages.length === 0 ? (

            <div className="suggestions">

              <div className="section-heading">
                <span>EXPLORE A CONVERSATION</span>
                <span>01 — 04</span>
              </div>

              <div className="suggestion-grid">

                {suggestions.map((item, index) => (

                  <button
                    key={item}
                    className="suggestion"
                    onClick={() => sendMessage(item)}
                    disabled={loading}
                  >
                    <span className="suggestion-index">
                      0{index + 1}
                    </span>

                    <span className="suggestion-label">
                      {item}
                    </span>

                    <span className="suggestion-arrow">
                      ↗
                    </span>
                  </button>

                ))}

              </div>
            </div>

          ) : (

            <div className="message-list">

              {messages.map((message, index) => (

                <article
                  className={`message ${message.role}`}
                  key={`${message.role}-${index}`}
                >

                  {message.role === "assistant" && (
                    <div className="message-avatar">
                      O
                    </div>
                  )}

                  <div className="message-content">

                    <div className="message-label">
                      {message.role === "user" ? "YOU" : "OLIVE AI"}
                    </div>

                    <div className="message-text">
                      {message.content}
                    </div>

                  </div>

                </article>

              ))}

              {loading && (

                <article className="message assistant">

                  <div className="message-avatar">
                    O
                  </div>

                  <div className="message-content">

                    <div className="message-label">
                      OLIVE AI
                    </div>

                    <div className="typing">
                      <span />
                      <span />
                      <span />
                    </div>

                  </div>

                </article>

              )}

              <div ref={bottomRef} />

            </div>

          )}

        </section>

        {/* MESSAGE COMPOSER */}

        <div className="composer-area">

          <form className="composer" onSubmit={handleSubmit}>

            <div className="composer-top">
              <span className="composer-indicator" />
              MESSAGE OLIVE

              <span className="composer-top-right">
                SECURE SESSION
              </span>
            </div>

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
              placeholder="Ask OLIVE anything..."
              rows={1}
              disabled={loading}
              aria-label="Message OLIVE"
            />

            <div className="composer-bottom">

              <span className="composer-hint">
                ENTER TO SEND
                <span> / </span>
                SHIFT + ENTER FOR NEW LINE
              </span>

              <button
                type="submit"
                className="send-button"
                disabled={!input.trim() || loading}
                aria-label="Send message"
              >
                ↗
              </button>

            </div>

          </form>

          <p className="disclaimer">
            OLIVE AI CAN MAKE MISTAKES. VERIFY IMPORTANT INFORMATION.
          </p>

        </div>

      </section>

      {/* FOOTER */}

      <footer className="footer">
        <span>OLIVE AI © 2026</span>

        <span>
          BUILT WITH CURIOSITY <b>✦</b>
        </span>

        <span>INTELLIGENCE SYSTEM / 01</span>
      </footer>

    </main>
  );
}

export default App;
