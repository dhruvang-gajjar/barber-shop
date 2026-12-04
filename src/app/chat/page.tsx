"use client";

import { useEffect, useState, useCallback, Suspense, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ConversationList from "@/components/ConversationList";
import ChatWindow from "@/components/ChatWindow";
import { fetchConversations, fetchMessages } from "@/lib/api";
import { subscribeRealtimeEvent } from "@/lib/realtime";
import { matchesWhatsAppScopeEvent } from "@/lib/whatsappScope";
import { useNotification } from "@/context/NotificationContext";
import type { ConversationSummary, StoredMessage } from "@/types";

function ChatInbox() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPhone = searchParams.get("phone");
  const { setUnreadCount } = useNotification();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(initialPhone);
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [, setIsPusherActive] = useState<boolean>(false);

  const [isLoadingConversations, setIsLoadingConversations] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);

  // Keep a ref to selectedPhone to avoid race conditions and stale Pusher callbacks
  const selectedPhoneRef = useRef<string | null>(selectedPhone);
  useEffect(() => {
    selectedPhoneRef.current = selectedPhone;
  }, [selectedPhone]);

  // Request counter to avoid race conditions when switching between chats quickly
  const activeRequestIdRef = useRef<number>(0);

  const hasLoadedInitialConversations = useRef(false);

  // Sync total unread count with Notification Context whenever conversations change
  useEffect(() => {
    const total = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);
    setUnreadCount(total);
  }, [conversations, setUnreadCount]);

  // Load conversations list from Cloudflare D1
  const loadConversations = useCallback(async (showLoading = false, force = false) => {
    if (showLoading) setIsLoadingConversations(true);
    const list = await fetchConversations(force);
    setConversations(list);
    if (showLoading) setIsLoadingConversations(false);
  }, []);

  // Load messages for a specific phone number with race-condition guard
  const loadMessages = useCallback(async (phone: string, showLoading = false, force = false) => {
    const reqId = ++activeRequestIdRef.current;
    if (showLoading) {
      setIsLoadingMessages(true);
      // Instantly clear old messages so they NEVER appear for the newly selected chat
      setMessages([]);
    }
    const msgs = await fetchMessages(phone, force);
    // Only commit messages if this request is still the active one and matches selected phone
    if (reqId === activeRequestIdRef.current && selectedPhoneRef.current === phone) {
      setMessages(msgs);
      setIsLoadingMessages(false);
    }
  }, []);

  // Initial load of conversation list (Only runs once on mount)
  useEffect(() => {
    if (hasLoadedInitialConversations.current) return;
    hasLoadedInitialConversations.current = true;
    loadConversations(true);
  }, [loadConversations]);

  // Sync from URL searchParams ONLY when changed externally (initial load or browser back/forward)
  const lastParamPhoneRef = useRef<string | null>(initialPhone);
  useEffect(() => {
    if (initialPhone !== lastParamPhoneRef.current) {
      lastParamPhoneRef.current = initialPhone;
      setSelectedPhone(initialPhone);
    }
  }, [initialPhone]);

  // When selected phone changes, fetch its initial message history
  useEffect(() => {
    if (selectedPhone) {
      loadMessages(selectedPhone, true);
    } else {
      setMessages([]);
    }
  }, [selectedPhone, loadMessages]);

  // Real-time WebSocket Subscription (Ably primary, Pusher fallback)
  useEffect(() => {
    // 1. Instant New Message Event
    const handleNewMessage = (data: {
      message: StoredMessage;
      phone_number: string;
      phone_number_id?: string;
    }) => {
      if (!matchesWhatsAppScopeEvent(data)) {
        return;
      }
      const newMsg = data.message;
      const phone = data.phone_number;

      if (selectedPhoneRef.current === phone) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
      }

      setConversations((prev) => {
        const existingIndex = prev.findIndex((c) => c.phone_number === phone);
        if (existingIndex >= 0) {
          const updated = [...prev];
          const currentItem = updated[existingIndex];
          updated[existingIndex] = {
            ...currentItem,
            last_message: newMsg.text || `[${newMsg.type}]`,
            last_timestamp: newMsg.timestamp,
            last_direction: newMsg.direction,
            unread_count:
              selectedPhoneRef.current === phone
                ? 0
                : (currentItem.unread_count || 0) + 1,
          };
          const item = updated.splice(existingIndex, 1)[0];
          return [item, ...updated];
        } else {
          const newConv: ConversationSummary = {
            phone_number: phone,
            sender_name: newMsg.sender_name || phone,
            last_message: newMsg.text || `[${newMsg.type}]`,
            last_timestamp: newMsg.timestamp,
            last_direction: newMsg.direction,
            unread_count: selectedPhoneRef.current === phone ? 0 : 1,
          };
          return [newConv, ...prev];
        }
      });
    };

    // 2. Instant Delivery Status Update (including async failure errors)
    const handleStatusUpdate = (data: {
      message_id: string;
      status: any;
      error_message?: string;
      errors?: any[];
    }) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== data.message_id) return m;
          let nextMeta = m.metadata_json;
          if (data.errors || data.error_message) {
            try {
              const parsed = m.metadata_json ? JSON.parse(m.metadata_json) : {};
              if (data.errors) parsed.errors = data.errors;
              if (data.error_message) parsed.error_message = data.error_message;
              nextMeta = JSON.stringify(parsed);
            } catch {}
          }
          return { ...m, status: data.status, metadata_json: nextMeta };
        })
      );
    };

    let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
    const unsubMsg = subscribeRealtimeEvent("new-message", handleNewMessage, (provider) => {
      setIsPusherActive(provider !== "none");
      if (provider === "none" && !fallbackPollTimer) {
        fallbackPollTimer = setInterval(() => {
          loadConversations(false, true);
          if (selectedPhoneRef.current) {
            loadMessages(selectedPhoneRef.current, false, true);
          }
        }, 8000);
      }
    });
    const unsubStatus = subscribeRealtimeEvent("status-update", handleStatusUpdate);

    return () => {
      if (fallbackPollTimer) clearInterval(fallbackPollTimer);
      unsubMsg();
      unsubStatus();
    };
  }, [loadConversations, loadMessages]);

  const selectedConversation = conversations.find(
    (c) => c.phone_number === selectedPhone
  );

  const handleSelectConversation = (phone: string) => {
    if (phone === selectedPhone) return;
    lastParamPhoneRef.current = phone;
    setSelectedPhone(phone);
    setMessages([]); // Instantly clear previous chat messages
    setIsLoadingMessages(true);

    // Mark as read locally
    setConversations((prev) =>
      prev.map((c) => (c.phone_number === phone ? { ...c, unread_count: 0 } : c))
    );
    const params = new URLSearchParams(searchParams.toString());
    params.set("phone", phone);
    router.replace(`/chat?${params.toString()}`);
  };

  const handleStartNewChat = (phone: string) => {
    lastParamPhoneRef.current = phone;
    setSelectedPhone(phone);
    setMessages([]);
    setIsLoadingMessages(true);
    const params = new URLSearchParams(searchParams.toString());
    params.set("phone", phone);
    router.replace(`/chat?${params.toString()}`);
    loadMessages(phone, true);
  };

  const handleBackToList = () => {
    lastParamPhoneRef.current = null;
    setSelectedPhone(null);
    setMessages([]);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("phone");
    const q = params.toString();
    router.replace(q ? `/chat?${q}` : "/chat");
  };

  return (
    <div className="h-[calc(100dvh-56px)] md:h-screen w-full flex flex-col overflow-hidden bg-slate-100">
      {/* Main Inbox Panels */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar Conversation List */}
        <ConversationList
          conversations={conversations}
          selectedPhone={selectedPhone}
          onSelectConversation={handleSelectConversation}
          onStartNewChat={handleStartNewChat}
          isLoading={isLoadingConversations}
          onRefresh={() => loadConversations(true, true)}
          className={selectedPhone ? "hidden md:flex" : "flex"}
        />

        {/* Main Chat Panel */}
        <ChatWindow
          phone={selectedPhone}
          senderName={selectedConversation?.sender_name}
          messages={messages}
          isLoading={isLoadingMessages}
          onRefresh={() => selectedPhone && loadMessages(selectedPhone, true, true)}
          onMessageSent={() => {
            if (selectedPhone) loadMessages(selectedPhone, false, true);
            loadConversations(false, true);
          }}
          onBack={handleBackToList}
          className={selectedPhone ? "flex" : "hidden md:flex"}
        />
      </div>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500 font-medium">Loading chat...</div>}>
      <ChatInbox />
    </Suspense>
  );
}
