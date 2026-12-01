"use client";

import React, { useState, useRef, useEffect } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

const INITIAL_MESSAGE: Message = {
  role: "assistant",
  content:
    "Xin chào quý khách! Em là **AI Concierge** – trợ lý lễ tân ảo của **Velora Hotel**. Em có thể hỗ trợ anh/chị kiểm tra phòng trống, báo giá, đặt phòng hoặc tra cứu đơn.\n\n---\n\nHello and welcome to **Velora Hotel**! I am your **AI Concierge**. How may I assist you with room availability, rates, booking, or reservation inquiries today?",
};

const QUICK_PROMPTS = [
  "Xem các hạng phòng & giá",
  "Kiểm tra phòng trống cuối tuần",
  "Tra cứu đơn đặt phòng",
];

function FormattedMessage({ text, isUser }: { text: string; isUser: boolean }) {
  const lines = text.split("\n");

  const renderInline = (line: string) => {
    const tokenRegex =
      /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+|\*\*[^*]+\*\*)/g;
    const parts = line.split(tokenRegex);

    return parts.map((part, idx) => {
      if (!part) return null;

      // Ảnh Markdown hiển thị mã QR đặt cọc
      const imgMatch = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch) {
        return (
          <div key={idx} style={{ margin: "10px 0" }}>
            <img
              src={imgMatch[2]}
              alt={imgMatch[1] || "QR Code"}
              style={{
                width: "180px",
                height: "180px",
                borderRadius: "12px",
                border: "1px solid #e7e5e4",
                backgroundColor: "#ffffff",
                padding: "6px",
                boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
                display: "block",
              }}
            />
          </div>
        );
      }

      // Link Markdown [text](url)
      const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        return (
          <a
            key={idx}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              textDecoration: "underline",
              fontWeight: 600,
              color: isUser ? "#6ee7b7" : "#047857",
              wordBreak: "break-all",
            }}
          >
            {linkMatch[1]}
          </a>
        );
      }

      // Link trần https://...
      if (/^https?:\/\//.test(part)) {
        return (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              textDecoration: "underline",
              fontWeight: 600,
              color: isUser ? "#6ee7b7" : "#047857",
              wordBreak: "break-all",
            }}
          >
            {part}
          </a>
        );
      }

      // Chữ in đậm **text**
      const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
      if (boldMatch) {
        return (
          <strong key={idx} style={{ fontWeight: 600 }}>
            {boldMatch[1]}
          </strong>
        );
      }

      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} style={{ height: "6px" }} />;
        return <div key={i}>{renderInline(line)}</div>;
      })}
    </div>
  );
}

export default function CozeChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isLoading]);

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || isLoading) return;

    const updatedMessages: Message[] = [...messages, { role: "user", content }];
    setMessages(updatedMessages);
    if (!textToSend) setInput("");
    setIsLoading(true);

    try {
      const apiMessages = updatedMessages.slice(1);
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMessages }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể kết nối máy chủ.");
      }

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.reply },
      ]);
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Đã có lỗi xảy ra.";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Dạ xin lỗi anh/chị, kết nối tạm thời gián đoạn (${errorMsg}). Anh/chị vui lòng thử lại hoặc gọi hotline **0868 588 824** để được hỗ trợ ngay ạ.`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    if (isLoading) return;
    setMessages([INITIAL_MESSAGE]);
  };

  return (
    <div
      style={{
        position: "fixed",
        bottom: "24px",
        right: "24px",
        zIndex: 99999,
        fontFamily: "var(--font-bevn), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      {/* Cửa sổ khung chat */}
      {isOpen && (
        <div
          data-lenis-prevent
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          style={{
            marginBottom: "12px",
            width: "380px",
            maxWidth: "calc(100vw - 32px)",
            height: "560px",
            maxHeight: "80vh",
            backgroundColor: "#ffffff",
            borderRadius: "20px",
            boxShadow: "0 20px 40px rgba(0, 0, 0, 0.25)",
            border: "1px solid #e7e5e4",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              backgroundColor: "#1c1917",
              color: "#ffffff",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "50%",
                  backgroundColor: "#047857",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: "bold",
                  fontSize: "16px",
                }}
              >
                V
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: "14px", lineHeight: 1.2 }}>
                  Velora AI Concierge
                </div>
                <div
                  style={{
                    fontSize: "11px",
                    color: "#6ee7b7",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    marginTop: "2px",
                  }}
                >
                  <span
                    style={{
                      width: "7px",
                      height: "7px",
                      borderRadius: "50%",
                      backgroundColor: "#34d399",
                      display: "inline-block",
                    }}
                  />
                  Lễ tân trực tuyến 24/7
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                type="button"
                onClick={handleReset}
                title="Tạo cuộc trò chuyện mới"
                style={{
                  background: "rgba(255, 255, 255, 0.12)",
                  color: "#d6d3d1",
                  border: "none",
                  borderRadius: "8px",
                  padding: "4px 8px",
                  fontSize: "11px",
                  cursor: "pointer",
                }}
              >
                Làm mới
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Đóng khung chat"
                style={{
                  background: "none",
                  color: "#d6d3d1",
                  border: "none",
                  fontSize: "20px",
                  lineHeight: 1,
                  padding: "4px 6px",
                  cursor: "pointer",
                }}
              >
                ×
              </button>
            </div>
          </div>

          {/* Danh sách tin nhắn */}
          <div
            data-lenis-prevent
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              overscrollBehavior: "contain",
              WebkitOverflowScrolling: "touch",
              padding: "16px",
              backgroundColor: "#f5f5f4",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            {messages.map((msg, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
                }}
              >
                <div
                  style={{
                    maxWidth: "85%",
                    borderRadius: "16px",
                    borderBottomRightRadius: msg.role === "user" ? "4px" : "16px",
                    borderBottomLeftRadius: msg.role === "assistant" ? "4px" : "16px",
                    padding: "10px 14px",
                    backgroundColor: msg.role === "user" ? "#1c1917" : "#ffffff",
                    color: msg.role === "user" ? "#ffffff" : "#292524",
                    border: msg.role === "assistant" ? "1px solid #e7e5e4" : "none",
                    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)",
                    fontSize: "13.5px",
                    lineHeight: 1.5,
                    wordBreak: "break-word",
                  }}
                >
                  <FormattedMessage text={msg.content} isUser={msg.role === "user"} />
                </div>
              </div>
            ))}

            {isLoading && (
              <div style={{ display: "flex", justifyContent: "flex-start" }}>
                <div
                  style={{
                    backgroundColor: "#ffffff",
                    color: "#78716c",
                    border: "1px solid #e7e5e4",
                    borderRadius: "16px",
                    borderBottomLeftRadius: "4px",
                    padding: "8px 14px",
                    fontSize: "12px",
                    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)",
                  }}
                >
                  AI Concierge đang kiểm tra thông tin...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Gợi ý câu hỏi nhanh */}
          {messages.length === 1 && !isLoading && (
            <div
              style={{
                padding: "8px 12px",
                backgroundColor: "#f5f5f4",
                borderTop: "1px solid #e7e5e4",
                display: "flex",
                flexWrap: "wrap",
                gap: "6px",
                flexShrink: 0,
              }}
            >
              {QUICK_PROMPTS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => sendMessage(q)}
                  style={{
                    fontSize: "11.5px",
                    backgroundColor: "#ffffff",
                    color: "#44403c",
                    border: "1px solid #d6d3d1",
                    borderRadius: "9999px",
                    padding: "4px 10px",
                    cursor: "pointer",
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Ô nhập tin nhắn */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            style={{
              padding: "10px 12px",
              backgroundColor: "#ffffff",
              borderTop: "1px solid #e7e5e4",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexShrink: 0,
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập câu hỏi hoặc yêu cầu..."
              disabled={isLoading}
              style={{
                flex: 1,
                fontSize: "13.5px",
                color: "#1c1917",
                backgroundColor: "#f5f5f4",
                border: "1px solid #e7e5e4",
                borderRadius: "9999px",
                padding: "9px 14px",
                outline: "none",
              }}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              style={{
                backgroundColor: isLoading || !input.trim() ? "#d6d3d1" : "#1c1917",
                color: "#ffffff",
                border: "none",
                borderRadius: "9999px",
                padding: "9px 16px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: isLoading || !input.trim() ? "not-allowed" : "pointer",
                flexShrink: 0,
              }}
            >
              Gửi
            </button>
          </form>
        </div>
      )}

      {/* Nút bong bóng mở chat cố định góc dưới phải */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Mở khung chat Velora AI Concierge"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          backgroundColor: "#1c1917",
          color: "#ffffff",
          padding: "12px 20px",
          borderRadius: "9999px",
          boxShadow: "0 10px 25px rgba(0, 0, 0, 0.25)",
          border: "1px solid rgba(255, 255, 255, 0.15)",
          cursor: "pointer",
          fontSize: "14px",
          fontWeight: 600,
          marginLeft: "auto",
        }}
      >
        <span style={{ fontSize: "16px" }}>💬</span>
        <span>Velora AI Concierge</span>
      </button>
    </div>
  );
}