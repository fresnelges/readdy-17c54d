// ─────────────────────────────────────────────────────────────
// ZIFEK — Boîte de réception marchand (messages privés clients)
// Le marchand échange avec ses clients via la table `messages`
// (sender_id / receiver_id). Chaque commerce ne voit que SES fils.
// ─────────────────────────────────────────────────────────────

export interface MsgRow {
  id: number;
  sender_id: number;
  receiver_id: number;
  message: string;
  created_at: string;
  is_read: number | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
}

export interface ContactInfo {
  id: number;
  name: string;
  user_name: string | null;
  image: string | null;
}

export interface Conversation {
  /** Id du client (l'autre partie du fil). */
  contactId: number;
  contact: ContactInfo | null;
  lastMessage: string;
  lastAt: string;
  unread: number;
  messages: MsgRow[];
}