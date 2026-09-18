import React, { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';

export interface EmojiItem {
  char: string;
  code: string;
  title: string;
}

export const QUICK_EMOJI_ITEMS: EmojiItem[] = [
  { char: '❤️', code: '2764-fe0f', title: 'Heart' },
  { char: '🙌', code: '1f64c', title: 'Hands up' },
  { char: '🔥', code: '1f525', title: 'Fire' },
  { char: '👏', code: '1f44f', title: 'Clap' },
  { char: '😢', code: '1f622', title: 'Cry' },
  { char: '😍', code: '1f60d', title: 'Love' },
  { char: '😮', code: '1f62e', title: 'Wow' },
  { char: '😂', code: '1f602', title: 'Laugh' },
  { char: '👍', code: '1f44d', title: 'Thumbs up' },
  { char: '🎉', code: '1f389', title: 'Party' },
  { char: '🙏', code: '1f64f', title: 'Pray' },
  { char: '✨', code: '2728', title: 'Sparkles' },
];

const EMOJI_TO_CODE_MAP: Record<string, string> = {
  '🙌': '1f64c',
  '🔥': '1f525',
  '👏': '1f44f',
  '😢': '1f622',
  '😍': '1f60d',
  '😮': '1f62e',
  '😂': '1f602',
  '👍': '1f44d',
  '🎉': '1f389',
  '🙏': '1f64f',
  '😊': '1f60a',
  '🥳': '1f973',
  '💯': '1f4af',
  '🚀': '1f680',
  '👌': '1f44c',
  '🤣': '1f923',
  '😎': '1f60e',
  '🤝': '1f91d',
  '💖': '1f496',
};

export function getEmojiCode(char: string): string | null {
  if (!char) return null;
  if (char === '❤️' || char === '\u2764' || char === '\u2764\uFE0F') return '2764-fe0f';
  if (char === '✨' || char === '\u2728' || char === '\u2728\uFE0F') return '2728';
  if (char === '✌️' || char === '✌' || char === '\u270C' || char === '\u270C\uFE0F') return '270c-fe0f';
  if (EMOJI_TO_CODE_MAP[char]) return EMOJI_TO_CODE_MAP[char];

  try {
    const codePoints: string[] = [];
    for (const ch of char) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined) {
        codePoints.push(cp.toString(16));
      }
    }
    const rawCode = codePoints.join('-').toLowerCase();
    if (rawCode === '2764') return '2764-fe0f';
    if (rawCode === '2728-fe0f') return '2728';
    return rawCode;
  } catch {
    return null;
  }
}

/**
 * WhatsApp / Apple styled Emoji Component
 * Displays the authentic 3D / glossy Apple/WhatsApp emoji icon,
 * with local asset priority, CDN fallback, and native character fallback.
 */
export const AppleEmoji: React.FC<{
  char: string;
  code?: string;
  className?: string;
  size?: number;
  alt?: string;
}> = ({ char, code, className = 'inline-block align-middle select-none', size = 20, alt }) => {
  const [error, setError] = useState(false);
  const emojiCode = code || getEmojiCode(char);

  if (error || !emojiCode) {
    return (
      <span
        className={className}
        style={{ fontSize: `${size}px`, lineHeight: 1 }}
        role="img"
        aria-label={alt || char}
      >
        {char}
      </span>
    );
  }

  return (
    <img
      src={`/emojis/${emojiCode}.png`}
      alt={alt || char}
      className={className}
      style={{ width: `${size}px`, height: `${size}px`, objectFit: 'contain' }}
      loading="lazy"
      draggable={false}
      onError={(e) => {
        const target = e.currentTarget;
        if (!target.dataset.fallbackTried) {
          target.dataset.fallbackTried = 'true';
          target.src = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.0.1/img/apple/64/${emojiCode}.png`;
        } else {
          setError(true);
        }
      }}
    />
  );
};

export const EMOJI_REGEX = /(\p{Extended_Pictographic}(?:[\uFE00-\uFE0F\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*)/gu;

/**
 * Renders any text (comment, reply, post) with authentic Apple/WhatsApp 3D emoji graphics.
 * If a comment is purely emojis (e.g. ❤️ or 🙌), it enlarges them gracefully just like WhatsApp & Instagram!
 * For mixed text and emojis, it inlines the 3D emoji at font height.
 */
export const RichEmojiText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className }) => {
  if (!text) return null;

  // Fast path: if no emoji characters exist, return plain text directly
  if (!/\p{Extended_Pictographic}/u.test(text)) {
    return <span className={className}>{text}</span>;
  }

  // Check if string contains only emojis & whitespace
  const nonEmojiChars = text.replace(EMOJI_REGEX, '').replace(/\s+/g, '');
  const isOnlyEmojis = nonEmojiChars.length === 0;

  const parts = text.split(EMOJI_REGEX).filter(Boolean);
  const emojiCount = parts.filter(p => /\p{Extended_Pictographic}/u.test(p)).length;

  let emojiSize = 18;
  if (isOnlyEmojis) {
    if (emojiCount === 1) emojiSize = 30;
    else if (emojiCount <= 3) emojiSize = 24;
    else emojiSize = 20;
  }

  return (
    <span className={className}>
      {parts.map((part, index) => {
        if (/\p{Extended_Pictographic}/u.test(part)) {
          return (
            <AppleEmoji
              key={index}
              char={part}
              size={emojiSize}
              className={`inline-block select-none ${
                isOnlyEmojis
                  ? 'align-middle mx-0.5 my-0.5'
                  : 'align-[-3px] mx-0.5'
              }`}
            />
          );
        }
        return <React.Fragment key={index}>{part}</React.Fragment>;
      })}
    </span>
  );
};

/**
 * Clean relative time format matching Instagram / WhatsApp (e.g. 'just now', '5m', '2h', '3d')
 */
export function formatInstaTime(dateStr: string | null | undefined): string {
  if (!dateStr) return 'just now';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return 'just now';

    const diffSecs = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSecs < 45) return 'just now';
    if (diffSecs < 3600) return `${Math.max(1, Math.floor(diffSecs / 60))}m`;
    if (diffSecs < 86400) return `${Math.floor(diffSecs / 3600)}h`;
    if (diffSecs < 604800) return `${Math.floor(diffSecs / 86400)}d`;

    return formatDistanceToNow(d, { addSuffix: false });
  } catch {
    return 'just now';
  }
}

/**
 * Strips duplicate @Name prefixes when rendering replies so the author name
 * appears cleanly in the header without being repeated inside the body text.
 */
export function parseCommentContent(content: string): { isReply: boolean; mention: string | null; body: string } {
  if (typeof content !== 'string' || !content.startsWith('@')) {
    return { isReply: false, mention: null, body: content || '' };
  }

  // Format 1: "@Full Name: message"
  const colonMatch = content.match(/^@([^:\n]+):\s*(.*)$/s);
  if (colonMatch) {
    return { isReply: true, mention: `@${colonMatch[1].trim()}`, body: colonMatch[2] };
  }

  // Format 2: "@Full Name message" (with space before body)
  const trimmed = content.slice(1);
  const lastSpace = trimmed.lastIndexOf(' ');
  if (lastSpace > 0) {
    const candidateName = trimmed.slice(0, lastSpace).trim();
    const candidateBody = trimmed.slice(lastSpace + 1).trim();
    return { isReply: true, mention: `@${candidateName}`, body: candidateBody };
  }

  return { isReply: true, mention: `@${trimmed}`, body: '' };
}

export interface CommentThreadItem {
  id: string;
  content: string;
  created_at: string;
  author_id: string;
  parent_id?: string | null;
  profiles?: {
    full_name?: string | null;
    avatar_url?: string | null;
  } | null;
  replies: CommentThreadItem[];
  [key: string]: any;
}

/**
 * Organizes raw flat comments/replies into hierarchical threads (root comments with nested replies)
 */
export function buildCommentThreads(rawComments: any[]): CommentThreadItem[] {
  const threads: CommentThreadItem[] = [];
  const commentMap = new Map<string, CommentThreadItem>();

  for (const c of rawComments) {
    const textContent = c.content || c.comment || '';
    const authorId = c.author_id || c.user_id || '';
    commentMap.set(c.id, {
      ...c,
      content: textContent,
      author_id: authorId,
      replies: [],
    });
  }

  function findRoot(parentId: string): CommentThreadItem | null {
    let curr = commentMap.get(parentId);
    while (curr && curr.parent_id && commentMap.has(curr.parent_id)) {
      curr = commentMap.get(curr.parent_id);
    }
    return curr ?? null;
  }

  for (const c of rawComments) {
    const wrapped = commentMap.get(c.id)!;
    const parentId = c.parent_id || c.parent_comment_id || null;

    if (parentId && commentMap.has(parentId)) {
      const root = findRoot(parentId);
      if (root && root.id !== wrapped.id) {
        root.replies.push(wrapped);
        continue;
      }
    }

    let matchedParent: CommentThreadItem | null = null;
    const isMention = typeof wrapped.content === 'string' && wrapped.content.trim().startsWith('@');
    if (isMention) {
      for (const candidate of threads) {
        const candName = (candidate.profiles?.full_name || '').toLowerCase();
        if (candName && wrapped.content.toLowerCase().includes(candName)) {
          matchedParent = candidate;
          break;
        }
      }
    }

    if (matchedParent) {
      matchedParent.replies.push(wrapped);
    } else {
      threads.push(wrapped);
    }
  }

  return threads;
}