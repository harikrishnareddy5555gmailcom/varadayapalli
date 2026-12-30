import * as React from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";

import { cn } from "@/lib/utils";

// Global cache of avatar URLs that returned 404 or failed to load to prevent repeated failing requests
const failedAvatarUrls = new Set<string>();

export function isBrokenOrOrphanedAvatar(url: unknown): boolean {
  if (!url || typeof url !== "string") return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (failedAvatarUrls.has(trimmed)) return true;
  if (trimmed.includes("fs2wbjkjzlqjvltxglke")) return true;
  return false;
}

const Avatar = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Root
    ref={ref}
    className={cn("relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full", className)}
    {...props}
  />
));
Avatar.displayName = AvatarPrimitive.Root.displayName;

const AvatarImage = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Image>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image>
>(({ className, src, onLoadingStatusChange, onError, ...props }, ref) => {
  const isInvalidUrl = isBrokenOrOrphanedAvatar(src);
  const [hasFailed, setHasFailed] = React.useState<boolean>(isInvalidUrl);

  React.useEffect(() => {
    setHasFailed(isBrokenOrOrphanedAvatar(src));
  }, [src]);

  const handleLoadingStatusChange = React.useCallback(
    (status: AvatarPrimitive.ImageLoadingStatus) => {
      if (status === "error" && typeof src === "string" && src.trim()) {
        failedAvatarUrls.add(src.trim());
        setHasFailed(true);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("vc:avatar-error", { detail: { url: src.trim() } }));
        }
      }
      onLoadingStatusChange?.(status);
    },
    [src, onLoadingStatusChange]
  );

  const handleError = React.useCallback(
    (event: React.SyntheticEvent<HTMLImageElement, Event>) => {
      if (typeof src === "string" && src.trim()) {
        failedAvatarUrls.add(src.trim());
        setHasFailed(true);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("vc:avatar-error", { detail: { url: src.trim() } }));
        }
      }
      onError?.(event);
    },
    [src, onError]
  );

  if (hasFailed) {
    return null;
  }

  return (
    <AvatarPrimitive.Image
      ref={ref}
      src={src}
      className={cn("aspect-square h-full w-full", className)}
      onLoadingStatusChange={handleLoadingStatusChange}
      onError={handleError}
      {...props}
    />
  );
});
AvatarImage.displayName = AvatarPrimitive.Image.displayName;

const AvatarFallback = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Fallback>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Fallback
    ref={ref}
    className={cn("flex h-full w-full items-center justify-center rounded-full bg-muted", className)}
    {...props}
  />
));
AvatarFallback.displayName = AvatarPrimitive.Fallback.displayName;

export { Avatar, AvatarImage, AvatarFallback };
