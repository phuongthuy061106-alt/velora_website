"use client";

import React, { useState, useRef, useEffect } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

const INITIAL_MESSAGE: Message = {
  role: "assistant",
  content:
    "Xin chào anh/chị! Em là **AI Concierge** của **Velora Hotel Sa Pa** 🌿\nEm có thể hỗ trợ anh/chị:\n- Tư vấn hạng phòng, tiện ích & dịch vụ\n- Kiểm tra phòng trống & báo giá chi tiết\n- Đặt phòng, tra cứu, đổi hoặc hủy đơn trực tiếp\n\nAnh/chị đang cần em hỗ trợ thông tin gì ạ?",
};

const QUICK_PROMPTS = [
  "Xem các hạng phòng & giá",
  "Kiểm tra phòng trống cuối tuần",
  "Tra cứu đơn đặt phòng",
];

function FormattedMessage({ text }: { text: string }) {
  const lines = text.split("\n");

  const renderInline = (line: string) => {
    const tokenRegex =
      /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+|\*\*[^*]+\*\*)/g;
    const parts = line.split(tokenRegex);

    return parts.map((part, idx) => {
      if (!part) return null;

      // Ảnh Markdown hiển thị mã QR
      const imgMatch = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch) {
        return (
          <div key={idx} className="my-2.5 flex flex-col items-start">
            <img
              src={imgMatch[2]}
              alt={imgMatch[1] || "QR Code"}
              className="w-44 h-44 rounded-xl border border-stone-200 bg-white p-1.5 shadow-sm"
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
            className="underline font-medium text-emerald-700 hover:text-emerald-900 break-all"
          >
            {linkMatch[1]}
          </a>
        );
      }

      // Link URL https://...
      if (/^https?:\/\//.test(part)) {
        return (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-medium text-emerald-700 hover:text-emerald-900 break-all"
          >
            {part}
          </a>
        );
      }

      // Chữ in đậm **text**
      const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
      if (boldMatch) {
        return (
          <strong key={idx} className="font-semibold">
            {boldMatch[1]}
          </strong>
        );
      }

      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1 text-sm leading-relaxed break-words">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1.5" />;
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
    <div className="fixed bottom-5 right-5 z-[9999] font-sans">
      {/* Cửa sổ khung chat nổi */}
      {isOpen && (
        <div className="mb-3 w-[350px] sm:w-[400px] h-[540px] max-h-[80vh] bg-white rounded-2xl shadow-2xl border border-stone-200 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-[#1c1917] text-white px-4 py-3.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-emerald-700/90 flex items-center justify-center text-base font-bold">
                V
              </div>
              <div>
                <div className="font-semibold text-sm leading-tight">
                  Velora AI Concierge
                </div>
                <div className="text-[11px] text-emerald-300 flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                  Lễ tân ảo Google Gemini
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                title="Tạo cuộc trò chuyện mới"
                className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition text-xs"
              >
                Làm mới
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Đóng khung chat"
                className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition text-lg leading-none"
              >
                ×
              </button>
            </div>
          </div>

          {/* Danh sách tin nhắn */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-stone-50">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                    msg.role === "user"
                      ? "bg-[#1c1917] text-white rounded-br-sm"
                      : "bg-white text-stone-800 border border-stone-200/80 rounded-bl-sm"
                  }`}
                >
                  <FormattedMessage text={msg.content} />
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white text-stone-500 border border-stone-200/80 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs shadow-sm">
                  AI Concierge đang kiểm tra thông tin...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Gợi ý câu hỏi nhanh */}
          {messages.length === 1 && !isLoading && (
            <div className="px-3 py-2 bg-stone-50 border-t border-stone-100 flex flex-wrap gap-1.5 shrink-0">
              {QUICK_PROMPTS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="text-xs bg-white hover:bg-emerald-50 text-stone-700 hover:text-emerald-800 border border-stone-200 rounded-full px-3 py-1 transition"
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
            className="p-3 bg-white border-t border-stone-200 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập câu hỏi hoặc yêu cầu đặt phòng..."
              disabled={isLoading}
              className="flex-1 text-sm text-stone-800 bg-stone-100 rounded-full px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-emerald-700/40 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="bg-[#1c1917] hover:bg-stone-800 disabled:bg-stone-300 text-white rounded-full px-4 py-2.5 text-sm font-medium transition shrink-0"
            >
              Gửi
            </button>
          </form>
        </div>
      )}

      {/* Nút bong bóng mở chat ở góc phải màn hình */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Mở khung chat Velora AI Concierge"
        className="ml-auto flex items-center gap-2.5 bg-[#1c1917] hover:bg-stone-800 text-white px-5 py-3.5 rounded-full shadow-xl transition transform hover:scale-[1.02]"
      >
        <span className="text-base">💬</span>
        <span className="font-semibold text-sm">Velora AI Concierge</span>
      </button>
    </div>
  );
}