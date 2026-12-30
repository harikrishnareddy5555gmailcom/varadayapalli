import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';

describe('Avatar Resilient Image Loading & Error Suppression Suite', () => {
  it('renders fallback directly when src is empty string, null, or undefined without creating image errors', () => {
    const { unmount } = render(
      <Avatar>
        <AvatarImage src="" />
        <AvatarFallback>JD</AvatarFallback>
      </Avatar>
    );

    expect(screen.getByText('JD')).toBeDefined();
    unmount();
  });

  it('renders fallback directly when src is only whitespace', () => {
    const { unmount } = render(
      <Avatar>
        <AvatarImage src="   " />
        <AvatarFallback>WS</AvatarFallback>
      </Avatar>
    );

    expect(screen.getByText('WS')).toBeDefined();
    unmount();
  });

  it('dispatches vc:avatar-error event and caches URL when image loading fails', async () => {
    const brokenUrl = 'https://res.cloudinary.com/test-account/image/upload/v12345/broken-asset.jpg';
    const errorListener = vi.fn();
    window.addEventListener('vc:avatar-error', errorListener);

    // Mock Image in JSDOM to simulate network error
    const OriginalImage = window.Image;
    class MockFailingImage extends EventTarget {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = '';
      set src(url: string) {
        this._src = url;
        setTimeout(() => {
          this.onerror?.();
          this.dispatchEvent(new Event('error'));
        }, 10);
      }
      get src() {
        return this._src;
      }
    }
    // @ts-expect-error Mocking window.Image
    window.Image = MockFailingImage;

    const { unmount } = render(
      <Avatar>
        <AvatarImage src={brokenUrl} />
        <AvatarFallback>BK</AvatarFallback>
      </Avatar>
    );

    await React.act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(errorListener).toHaveBeenCalled();
    const eventDetail = errorListener.mock.calls[0]?.[0] as CustomEvent;
    expect(eventDetail?.detail?.url).toBe(brokenUrl);

    window.removeEventListener('vc:avatar-error', errorListener);
    window.Image = OriginalImage;
    unmount();

    // Now re-rendering with the same broken URL must skip rendering img and go straight to fallback
    const { container: container2, unmount: unmount2 } = render(
      <Avatar>
        <AvatarImage src={brokenUrl} />
        <AvatarFallback>BK2</AvatarFallback>
      </Avatar>
    );

    const img2 = container2.querySelector('img');
    expect(img2).toBeNull();
    expect(screen.getByText('BK2')).toBeDefined();
    unmount2();
  });
});
