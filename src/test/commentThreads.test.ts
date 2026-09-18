import { describe, it, expect } from 'vitest';

interface CommentItem {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  parent_id?: string | null;
  profiles?: { full_name?: string | null; avatar_url?: string | null } | null;
  replies: CommentItem[];
}

function buildCommentThreads(rawComments: any[]): CommentItem[] {
  const threads: CommentItem[] = [];
  const commentMap = new Map<string, CommentItem>();

  for (const c of rawComments) {
    commentMap.set(c.id, { ...c, replies: [] });
  }

  function findRoot(parentId: string): CommentItem | null {
    let curr = commentMap.get(parentId);
    while (curr && curr.parent_id && commentMap.has(curr.parent_id)) {
      curr = commentMap.get(curr.parent_id);
    }
    return curr ?? null;
  }

  for (const c of rawComments) {
    const wrapped = commentMap.get(c.id)!;

    if (c.parent_id && commentMap.has(c.parent_id)) {
      const root = findRoot(c.parent_id);
      if (root && root.id !== wrapped.id) {
        root.replies.push(wrapped);
        continue;
      }
    }

    let matchedParent: CommentItem | null = null;
    const isMention = typeof c.content === 'string' && c.content.trim().startsWith('@');
    if (isMention) {
      for (const candidate of threads) {
        const candName = (candidate.profiles?.full_name || '').toLowerCase();
        if (candName && c.content.toLowerCase().includes(candName)) {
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

function formatInstaTime(dateLike?: string | Date | null): string {
  if (!dateLike) return '';
  const date = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (Number.isNaN(date.getTime())) return '';
  const diffSecs = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSecs < 60) return 'now';
  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 52) return `${diffWeeks}w`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y`;
}

describe('Instagram-style comment threading', () => {
  it('nests explicit parent_id replies under the root comment', () => {
    const comments = [
      { id: '1', content: 'Top-level comment', profiles: { full_name: 'Harikrishna' } },
      { id: '2', parent_id: '1', content: 'Reply 1', profiles: { full_name: 'John' } },
      { id: '3', parent_id: '1', content: 'Reply 2', profiles: { full_name: 'Mary' } },
    ];
    const threads = buildCommentThreads(comments);
    expect(threads.length).toBe(1);
    expect(threads[0].replies.length).toBe(2);
    expect(threads[0].replies[0].id).toBe('2');
    expect(threads[0].replies[1].id).toBe('3');
  });

  it('nests legacy mention comments under the mentioned author comment', () => {
    const comments = [
      { id: '1', content: 'hi', profiles: { full_name: 'Ambarapu Hari Krishna Reddy' } },
      { id: '2', content: '@Ambarapu Hari Krishna Reddy hi reply 1', profiles: { full_name: 'Ambarapu Hari Krishna Reddy' } },
      { id: '3', content: '@Ambarapu Hari Krishna Reddy hi reply 2', profiles: { full_name: 'Ambarapu Hari Krishna Reddy' } },
    ];
    const threads = buildCommentThreads(comments);
    expect(threads.length).toBe(1);
    expect(threads[0].content).toBe('hi');
    expect(threads[0].replies.length).toBe(2);
  });

  it('formats Instagram-style concise timestamps', () => {
    const now = Date.now();
    expect(formatInstaTime(new Date(now - 10 * 1000))).toBe('now');
    expect(formatInstaTime(new Date(now - 45 * 60 * 1000))).toBe('45m');
    expect(formatInstaTime(new Date(now - 3 * 3600 * 1000))).toBe('3h');
    expect(formatInstaTime(new Date(now - 4 * 24 * 3600 * 1000))).toBe('4d');
    expect(formatInstaTime(new Date(now - 3 * 7 * 24 * 3600 * 1000))).toBe('3w');
  });

  it('strips leading author mention so profile name is not shown twice in comment text', () => {
    const parseCommentContent = (content: string) => {
      if (typeof content !== 'string' || !content.startsWith('@')) {
        return { isReply: false, mention: null, body: content || '' };
      }
      const colonMatch = content.match(/^@([^:\n]+):\s*(.*)$/s);
      if (colonMatch) {
        return { isReply: true, mention: `@${colonMatch[1].trim()}`, body: colonMatch[2] };
      }
      const trimmed = content.slice(1);
      const lastSpace = trimmed.lastIndexOf(' ');
      if (lastSpace > 0) {
        const candidateName = trimmed.slice(0, lastSpace).trim();
        const candidateBody = trimmed.slice(lastSpace + 1).trim();
        return { isReply: true, mention: `@${candidateName}`, body: candidateBody };
      }
      return { isReply: true, mention: `@${trimmed}`, body: '' };
    };

    // Case 1: @Ambarapu Hari Krishna Reddy hi
    const res1 = parseCommentContent('@Ambarapu Hari Krishna Reddy hi');
    expect(res1.body).toBe('hi');

    // Case 2: @Ambarapu Hari Krishna Reddy: hello there
    const res2 = parseCommentContent('@Ambarapu Hari Krishna Reddy: hello there');
    expect(res2.body).toBe('hello there');

    // Case 3: Normal comment without mention
    const res3 = parseCommentContent('Great celebration!');
    expect(res3.body).toBe('Great celebration!');
  });

  it('correctly maps and identifies WhatsApp/Apple 3D emojis', async () => {
    const { getEmojiCode, EMOJI_REGEX } = await import('@/lib/commentUtils');

    expect(getEmojiCode('❤️')).toBe('2764-fe0f');
    expect(getEmojiCode('\u2764')).toBe('2764-fe0f');
    expect(getEmojiCode('🙌')).toBe('1f64c');
    expect(getEmojiCode('🔥')).toBe('1f525');
    expect(getEmojiCode('👏')).toBe('1f44f');
    expect(getEmojiCode('🎉')).toBe('1f389');

    const sampleText = 'Superb post! 🙌 Brother ❤️ Thanks!!';
    const matches = sampleText.match(EMOJI_REGEX);
    expect(matches).toEqual(['🙌', '❤️']);

    const onlyEmoji = '❤️';
    const nonEmoji = onlyEmoji.replace(EMOJI_REGEX, '').replace(/\s+/g, '');
    expect(nonEmoji.length).toBe(0);
  });
});

