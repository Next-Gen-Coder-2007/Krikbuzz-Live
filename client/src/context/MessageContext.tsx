import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from "lucide-react";

export type MessageType = "success" | "error" | "info" | "warning";

interface MessageItem {
  id: number;
  type: MessageType;
  text: string;
  duration: number;
}

interface MessageContextValue {
  showMessage: (text: string, type?: MessageType, durationMs?: number) => void;
  showSuccess: (text: string, durationMs?: number) => void;
  showError: (text: string, durationMs?: number) => void;
  showInfo: (text: string, durationMs?: number) => void;
  showWarning: (text: string, durationMs?: number) => void;
  dismissMessage: (id: number) => void;
}

const DEFAULT_DURATION_MS = 5000;

const MessageContext = createContext<MessageContextValue | null>(null);

const MESSAGE_STYLES: Record<
  MessageType,
  { container: string; iconColor: string; bar: string; Icon: typeof Info }
> = {
  success: {
    container: "bg-[#ECFDF5] border-[#10B981] text-[#064E3B]",
    iconColor: "text-[#059669]",
    bar: "bg-[#10B981]",
    Icon: CheckCircle2,
  },
  error: {
    container: "bg-[#FEF2F2] border-[#EF4444] text-[#7F1D1D]",
    iconColor: "text-[#DC2626]",
    bar: "bg-[#EF4444]",
    Icon: AlertCircle,
  },
  info: {
    container: "bg-[#EFF6FF] border-[#3B82F6] text-[#1E3A8A]",
    iconColor: "text-[#2563EB]",
    bar: "bg-[#3B82F6]",
    Icon: Info,
  },
  warning: {
    container: "bg-[#FFFBEB] border-[#F59E0B] text-[#78350F]",
    iconColor: "text-[#D97706]",
    bar: "bg-[#F59E0B]",
    Icon: AlertTriangle,
  },
};

export function MessageProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef<Map<number, number>>(new Map());

  const dismissMessage = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const showMessage = useCallback(
    (text: string, type: MessageType = "info", durationMs = DEFAULT_DURATION_MS) => {
      const id = nextId.current++;
      setMessages((prev) => [...prev.slice(-3), { id, type, text, duration: durationMs }]);
      const timer = window.setTimeout(() => dismissMessage(id), durationMs);
      timers.current.set(id, timer);
    },
    [dismissMessage],
  );

  const showSuccess = useCallback(
    (text: string, durationMs = DEFAULT_DURATION_MS) => showMessage(text, "success", durationMs),
    [showMessage],
  );
  const showError = useCallback(
    (text: string, durationMs = DEFAULT_DURATION_MS) => showMessage(text, "error", durationMs),
    [showMessage],
  );
  const showInfo = useCallback(
    (text: string, durationMs = DEFAULT_DURATION_MS) => showMessage(text, "info", durationMs),
    [showMessage],
  );
  const showWarning = useCallback(
    (text: string, durationMs = DEFAULT_DURATION_MS) => showMessage(text, "warning", durationMs),
    [showMessage],
  );

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach((timer) => window.clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  return (
    <MessageContext.Provider
      value={{ showMessage, showSuccess, showError, showInfo, showWarning, dismissMessage }}
    >
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-5 right-5 z-[100] flex w-[calc(100%-2.5rem)] max-w-sm flex-col gap-2.5"
      >
        <AnimatePresence>
          {messages.map((msg) => {
            const style = MESSAGE_STYLES[msg.type];
            const Icon = style.Icon;
            return (
              <motion.div
                key={msg.id}
                role={msg.type === "error" ? "alert" : "status"}
                initial={{ opacity: 0, x: 32, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 32, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className={`pointer-events-auto relative overflow-hidden rounded-xl border border-l-4 px-4 py-3 shadow-lg ${style.container}`}
              >
                <div className="flex items-start gap-2.5">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} strokeWidth={2.25} />
                  <p className="flex-1 text-sm font-medium leading-snug">{msg.text}</p>
                  <button
                    type="button"
                    onClick={() => dismissMessage(msg.id)}
                    aria-label="Dismiss message"
                    className="shrink-0 rounded-md p-0.5 opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
                <motion.div
                  aria-hidden="true"
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: msg.duration / 1000, ease: "linear" }}
                  style={{ transformOrigin: "left" }}
                  className={`absolute bottom-0 left-0 h-1 w-full ${style.bar}`}
                />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </MessageContext.Provider>
  );
}

export function useMessage(): MessageContextValue {
  const ctx = useContext(MessageContext);
  if (!ctx) {
    throw new Error("useMessage must be used within a MessageProvider");
  }
  return ctx;
}
