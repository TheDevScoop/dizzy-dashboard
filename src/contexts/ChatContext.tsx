import { createContext, useContext, type ReactNode } from "react";
import { useChatStream } from "../hooks/useChatStream.ts";

type ChatContextValue = ReturnType<typeof useChatStream>;

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const chat = useChatStream();
  return <ChatContext.Provider value={chat}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used within ChatProvider");
  return ctx;
}
